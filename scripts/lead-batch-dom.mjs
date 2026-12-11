#!/usr/bin/env node
// Private, GET/HEAD-only homepage observations for an owner-authorized lead batch.
// Uses Designchecker's existing DNS-pinned public proxy; no screenshots or public artifacts.
import { chromium } from 'playwright';
import axe from 'axe-core';
import { startPublicNetworkProxy } from '../legacy/checklist/src/public-proxy.js';
import { assertPublicUrl, isBlockedHostnameLiteral } from '../legacy/checklist/src/net.js';
import { isProtectionInterstitial } from './public-page-protection.mjs';

const LIMIT = 300;
const WORKERS = 3;
const VIEWPORTS = [{name: 'mobile', width: 390, height: 844},
                   {name: 'desktop', width: 1440, height: 900}];
const BOOKING = /\b(boek|boeken|boekings|afspraak|reserveer|reserveren|boek nu|plan online|booking|book now|schedule|appointment|reservation|table)\b/i;
const CONTACT = /\b(contact|offerte|bel ons|mail ons|aanvragen|vraag aan|bereik ons|contact us|request quote|call us|get in touch)\b/i;

export function classifyHomepage(snapshot) {
  if (!snapshot || snapshot.status !== 'observed' || !Array.isArray(snapshot.views)) {
    return {status: 'NIET_VERIFIEERBAAR', reason: 'browser_observation_unavailable'};
  }
  const m = snapshot.views.find(v => v.name === 'mobile');
  const d = snapshot.views.find(v => v.name === 'desktop');
  if (!m || !d || !m.observed || !d.observed) {
    return {status: 'NIET_VERIFIEERBAAR', reason: 'both_viewports_not_observed'};
  }
  const confirmed = [];
  if (m.overflow === true) confirmed.push('mobile_horizontal_overflow_observed');
  if (m.brokenImages > 0 && d.brokenImages > 0) confirmed.push('broken_images_on_both_viewports');
  const warnings = [];
  if (m.ctaCount === 0 && d.ctaCount === 0) warnings.push('no_visible_contact_cta_on_sampled_homepage');
  if (m.bookingCount === 0 && d.bookingCount === 0) warnings.push('no_visible_booking_link_on_sampled_homepage');
  const link = m.googleMapsLink || d.googleMapsLink;
  return {
    status: 'BEVESTIGD',
    inspected: 'homepage_only_mobile_and_desktop',
    viewports: {
      mobile: m,
      desktop: d,
    },
    confirmed_render_issues: confirmed,
    potential_improvements_manual_review: warnings,
    public_google_profile: link ? 'LINK_SEEN_NOT_PROFILE_VERIFIED' : 'NOT_RUN_GOOGLE_MAPS_SOURCE',
    google_reviews: 'NOT_RUN_GOOGLE_MAPS_SOURCE',
    booking_functional_test: 'NOT_RUN_NO_RESERVATION',
    conversion_rate: 'NO_CONVERSION_ANALYTICS',
    sales_opportunity: 'CONTACT_REVIEW_REQUIRED_ONLY_IF_EVIDENCE_CONFIRMED',
    paid_ahrefs_units: 0,
  };
}

function validUrl(value) {
  let u;
  try { u = new URL(String(value)); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password ||
      u.port || u.search || u.hash || isBlockedHostnameLiteral(u.hostname)) return null;
  return u;
}

function sameOfficialHost(original, finalUrl) {
  const u = validUrl(finalUrl);
  return Boolean(u && u.hostname.replace(/^www\./i, '').toLowerCase() ===
    original.hostname.replace(/^www\./i, '').toLowerCase());
}

// Diagnostic labels only: exactly the same navigation acceptance predicate.
// Never print an observed URL, redirect target, response body or error message.
export function navigationFailure(original, status, finalUrl) {
  if (status === null || status === undefined) return 'browser_no_response';
  if (status !== 200) {
    if (status === 401) return 'http_401';
    if (status === 403) return 'http_403';
    if (status === 429) return 'http_429';
    if (status >= 400 && status < 500) return 'http_4xx';
    if (status >= 500 && status < 600) return 'http_5xx';
    return 'http_other_status';
  }
  if (sameOfficialHost(original, finalUrl)) return null;
  let u;
  try { u = new URL(String(finalUrl)); } catch { return 'final_url_invalid'; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password ||
      u.port || isBlockedHostnameLiteral(u.hostname)) return 'final_url_invalid';
  if (u.hostname.replace(/^www\./i, '').toLowerCase() !==
      original.hostname.replace(/^www\./i, '').toLowerCase()) return 'cross_origin';
  if (u.search || u.hash) return 'final_url_query_or_fragment';
  return 'final_url_invalid';
}

async function inspectOne(browser, input, detailedNavigationFailure) {
  const target = validUrl(input.url);
  if (!target) return {key: input.key, status: 'NIET_VERIFIEERBAAR', reason: 'invalid_official_url'};
  try { await assertPublicUrl(target.href, {allowQuery:false}); }
  catch { return {key: input.key, status: 'NIET_VERIFIEERBAAR', reason: 'dns_or_public_url_unavailable'}; }
  const views = [];
  for (const viewport of VIEWPORTS) {
    let context;
    try {
      context = await browser.newContext({
        viewport: {width: viewport.width, height: viewport.height},
        reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: false,
        javaScriptEnabled: true
      });
      await context.route('**/*', async route => {
        const request = route.request();
        let u;
        try {u = new URL(request.url());} catch {await route.abort('blockedbyclient'); return;}
        if (!['GET','HEAD'].includes(request.method().toUpperCase()) ||
            !['http:','https:'].includes(u.protocol) || u.username || u.password ||
            u.port || isBlockedHostnameLiteral(u.hostname)) {
          await route.abort('blockedbyclient'); return;
        }
        await route.continue(); // DNS-pinned proxy rejects every non-public address.
      });
      await context.routeWebSocket('**/*', route => route.close());
      const page = await context.newPage();
      const response = await page.goto(target.href, {waitUntil:'domcontentloaded', timeout: 20000});
      const failure = navigationFailure(target, response ? response.status() : null, page.url());
      if (failure) {
        return {key: input.key, status: 'NIET_VERIFIEERBAAR',
          reason: detailedNavigationFailure ? failure : 'http_or_cross_origin'};
      }
      const observed = await page.evaluate(({BOOKING_PATTERN, CONTACT_PATTERN}) => {
        const br = new RegExp(BOOKING_PATTERN, 'i');
        const cr = new RegExp(CONTACT_PATTERN, 'i');
        const links = [...document.querySelectorAll('a[href],button')]
          .filter(el => el.getClientRects().length).slice(0, 200);
        let ctaCount = 0, bookingCount = 0, phoneLink = false, emailLink = false, googleMapsLink = false;
        for (const el of links) {
          const label = ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || ''))
            .replace(/\s+/g, ' ').trim().slice(0,120);
          const href = el.getAttribute('href') || '';
          if (cr.test(label)) ctaCount++;
          if (br.test(label) || /(?:book|booking|appointment|reserver|afspraak)/i.test(href.slice(0,250))) bookingCount++;
          if (href.startsWith('tel:')) phoneLink = true;
          if (href.startsWith('mailto:')) emailLink = true;
          if (/^https?:\/\/(?:www\.)?(?:google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)\//i.test(href)) googleMapsLink = true;
        }
        return {
          name: document.documentElement.clientWidth <= 500 ? 'mobile' : 'desktop',
          observed: true,
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 6,
          brokenImages: [...document.images].filter(img => img.complete && img.naturalWidth === 0).length,
          ctaCount, bookingCount, phoneLink, emailLink, googleMapsLink,
          h1Count: document.querySelectorAll('h1').length,
          formCount: document.querySelectorAll('form').length
        };
      }, {BOOKING_PATTERN: BOOKING.source, CONTACT_PATTERN: CONTACT.source});
      if (isProtectionInterstitial(await page.title())) {
        return {key: input.key, status: 'NIET_VERIFIEERBAAR', reason: 'challenge'};
      }
      observed.name = viewport.name;
      if (viewport.name === 'mobile') {
        try {
          await page.addScriptTag({content: axe.source});
          const audit = await page.evaluate(async () => await window.axe.run(document, {
            runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag22aa']}
          }));
          observed.axeViolationCount = audit.violations.length;
          observed.accessibility = 'automated_axe_only_not_wcag_conformance';
        } catch {
          observed.axeViolationCount = null;
          observed.accessibility = 'NOT_RUN';
        }
      }
      views.push(observed);
    } catch {
      return {key: input.key, status: 'NIET_VERIFIEERBAAR', reason: 'browser_runtime_unavailable'};
    } finally {
      if (context) await context.close().catch(() => {});
    }
  }
  return {key: input.key, ...classifyHomepage({status: 'observed', views})};
}

export async function auditBatch(entries, {detailedNavigationFailure = false} = {}) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > LIMIT ||
      entries.some(x => !x || typeof x.key !== 'string' || x.key.length > 120 ||
                              typeof x.url !== 'string' || x.url.length > 512) ||
      new Set(entries.map(x => x.key)).size !== entries.length) {
    throw Error('invalid_batch');
  }
  // Each URL receives an independent public-IP preflight inside inspectOne.
  // One bad DNS result must not block the remaining verified companies.
  const proxy = await startPublicNetworkProxy();
  let browser;
  try {
    browser = await chromium.launch({headless:true,
      proxy:{server:proxy.url},
      args:['--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp']});
    const output = new Array(entries.length);
    let next = 0;
    await Promise.all(Array.from({length: Math.min(WORKERS, entries.length)}, async () => {
      while (next < entries.length) {
        const i = next++;
        output[i] = await inspectOne(browser, entries[i], detailedNavigationFailure);
      }
    }));
    return output;
  } finally {
    if (browser) await browser.close().catch(() => {});
    await proxy.close().catch(() => {});
  }
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 150000) throw Error('batch_too_large');
  }
  const parsed = JSON.parse(input);
  const results = await auditBatch(parsed, {detailedNavigationFailure: process.argv[2] === '--diagnose-navigation'});
  process.stdout.write(JSON.stringify({results}));
}

if (process.argv[1]?.endsWith('/lead-batch-dom.mjs')) {
  main().catch(() => {
    // Never print URLs, identities, browser responses or exception messages.
    process.stdout.write(JSON.stringify({fatal:'BROWSER_GATE_FAILED'}));
    process.exitCode = 1;
  });
}
