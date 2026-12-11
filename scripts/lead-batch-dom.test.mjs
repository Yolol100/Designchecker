import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyHomepage, navigationFailure} from './lead-batch-dom.mjs';

const view = (name, extra={}) => ({
  name, observed:true, overflow:false, brokenImages:0, ctaCount:1,
  bookingCount:1, phoneLink:true, emailLink:false, googleMapsLink:false,
  h1Count:1, formCount:0, ...extra
});

test('a browser observation is not a conversion-rate or Google review claim', () => {
  const x=classifyHomepage({status:'observed',views:[view('mobile'),view('desktop')]});
  assert.equal(x.status,'BEVESTIGD');
  assert.equal(x.google_reviews,'NOT_RUN_GOOGLE_MAPS_SOURCE');
  assert.equal(x.conversion_rate,'NO_CONVERSION_ANALYTICS');
  assert.equal(x.paid_ahrefs_units,0);
  assert.equal(x.booking_functional_test,'NOT_RUN_NO_RESERVATION');
  assert.equal(x.confirmed_render_issues.length,0);
});

test('confirmed mobile overflow is evidence; no booking link needs review, not a sales claim', () => {
  const x=classifyHomepage({status:'observed',views:[
    view('mobile',{overflow:true,bookingCount:0,ctaCount:0}),
    view('desktop',{bookingCount:0,ctaCount:0})
  ]});
  assert.deepEqual(x.confirmed_render_issues,['mobile_horizontal_overflow_observed']);
  assert.ok(x.potential_improvements_manual_review.includes('no_visible_booking_link_on_sampled_homepage'));
  assert.ok(x.potential_improvements_manual_review.includes('no_visible_contact_cta_on_sampled_homepage'));
  assert.equal(x.sales_opportunity,'CONTACT_REVIEW_REQUIRED_ONLY_IF_EVIDENCE_CONFIRMED');
});

test('failed or one-sided viewport never emits confirmed findings', () => {
  for(const views of [[],[view('mobile')],[view('mobile'),view('desktop',{observed:false})]]){
    const x=classifyHomepage({status:'observed',views});
    assert.equal(x.status,'NIET_VERIFIEERBAAR');
    assert.equal(x.confirmed_render_issues,undefined);
  }
  assert.equal(classifyHomepage({status:'challenge'}).status,'NIET_VERIFIEERBAAR');
});

test('public Google Maps link on a business site is not independent profile validation', () => {
  const x=classifyHomepage({status:'observed',views:[
    view('mobile',{googleMapsLink:true}),view('desktop')
  ]});
  assert.equal(x.public_google_profile,'LINK_SEEN_NOT_PROFILE_VERIFIED');
  assert.equal(x.google_reviews,'NOT_RUN_GOOGLE_MAPS_SOURCE');
});


test('navigation diagnostic distinguishes HTTP and URL failures without weakening acceptance', () => {
  const origin = new URL('https://fixture.invalid/');
  for (const [status, finalUrl, expected] of [
    [200, 'https://fixture.invalid/', null],
    [200, 'https://www.fixture.invalid/path', null],
    [200, 'https://other.invalid/', 'cross_origin'],
    [200, 'https://fixture.invalid/?token=private', 'final_url_query_or_fragment'],
    [200, 'https://fixture.invalid/#section', 'final_url_query_or_fragment'],
    [200, 'https://user@fixture.invalid/', 'final_url_invalid'],
    [200, 'https://fixture.invalid:8443/', 'final_url_invalid'],
    [200, 'http://127.0.0.1/', 'final_url_invalid'],
    [200, 'not a URL', 'final_url_invalid'],
    [null, 'https://fixture.invalid/', 'browser_no_response'],
    [401, 'https://fixture.invalid/', 'http_401'],
    [403, 'https://fixture.invalid/', 'http_403'],
    [429, 'https://fixture.invalid/', 'http_429'],
    [404, 'https://fixture.invalid/', 'http_4xx'],
    [503, 'https://fixture.invalid/', 'http_5xx'],
    [301, 'https://fixture.invalid/', 'http_other_status']
  ]) {
    assert.equal(navigationFailure(origin, status, finalUrl), expected);
  }
});
