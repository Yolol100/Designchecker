import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyHomepage} from './lead-batch-dom.mjs';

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
