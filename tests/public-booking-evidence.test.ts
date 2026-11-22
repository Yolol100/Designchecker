import test from 'node:test';
import assert from 'node:assert/strict';
import { findBookingRouteCandidates } from '../src/tools/design.js';

test('visible booking links are extracted in one pass without another browser request', () => {
  const links = [
    { text: 'Reserveer online', ariaLabel: null, href: 'https://example.com/reserveer' },
    { text: 'Reserveringsvoorwaarden', ariaLabel: null, href: 'https://example.com/voorwaarden' },
    { text: 'Neem contact op', ariaLabel: 'Plan een afspraak', href: 'https://example.com/afspraak' },
    { text: 'Book a table', ariaLabel: null, href: 'https://example.com/book' },
    { text: 'Reserveer online', ariaLabel: null, href: 'https://example.com/reserveer' },
    { text: 'Afspraak annuleren', ariaLabel: null, href: 'https://example.com/cancel' }
  ];
  const result = findBookingRouteCandidates(links);
  assert.deepEqual(result.map((row) => row.linkIndex), [0, 2, 3]);
  assert.ok(result.every((row) => row.source === 'visible_anchor'));
  assert.ok(result.every((row) => typeof row.label === 'string' && row.label.length <= 100));
});

test('booking detection does not infer problems from absent or informational links', () => {
  assert.deepEqual(findBookingRouteCandidates([
    { text: 'Geen boekingen mogelijk', ariaLabel: null, href: 'https://example.com/info' },
    { text: 'Bekijk de contactpagina', ariaLabel: null, href: 'https://example.com/contact' },
    { text: 'Veelgestelde vragen over reserveren', ariaLabel: null, href: 'https://example.com/faq' },
    { text: 'Reserveren', ariaLabel: null, href: 'javascript:alert(1)' },
    { text: 'Book now', ariaLabel: null, href: 'http://username:password@example.com/path' },
    { text: 'Reserveer nu', ariaLabel: null, href: 'http://127.0.0.1/admin' },
    { text: 'Reserveer', ariaLabel: null, href: 'http://localhost/private' },
    { text: 'Book now', ariaLabel: null, href: 'http://169.254.169.254/latest/meta-data/' }
  ]), []);
});

test('booking route candidates are capped and deterministic on large pages', () => {
  const links = Array.from({ length: 300 }, (_, index) => ({
    text: 'Maak een afspraak',
    ariaLabel: null,
    href: 'https://example.com/boek/' + index
  }));
  assert.equal(findBookingRouteCandidates(links).length, 12);
  assert.equal(findBookingRouteCandidates(links, 0).length, 0);
  assert.equal(findBookingRouteCandidates(links, 2).length, 2);
  assert.deepEqual(findBookingRouteCandidates(links, 2), findBookingRouteCandidates(links, 2));
});

test('international booking labels work while irrelevant site links remain excluded', () => {
  const links = [
    { text: 'Schedule a call', ariaLabel: null, href: 'https://example.com/schedule' },
    { text: 'Make an appointment', ariaLabel: null, href: 'https://example.com/appointment' },
    { text: 'Onze diensten', ariaLabel: null, href: 'https://example.com/diensten' },
    { text: 'Booking policy', ariaLabel: null, href: 'https://example.com/booking-policy' }
  ];
  assert.deepEqual(findBookingRouteCandidates(links).map((row) => row.linkIndex), [0, 1]);
});
