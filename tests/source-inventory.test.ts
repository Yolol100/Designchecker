import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSourceAssetInventory, buildWordPressAssetHints, extractCssBackgroundUrls, normalizeSourceAssetUrl
} from '../src/core/source-inventory.js';

test('asset URLs are resolved, de-duplicated and stripped of sensitive query strings', () => {
  const result = buildSourceAssetInventory('https://example.com/about', [
    { kind: 'image', rawUrl: '/media/hero.jpg?token=private&width=1200#part', alt: 'Hero', width: 1200, height: 600, visible: true },
    { kind: 'image', rawUrl: 'https://example.com/media/hero.jpg?token=other', alt: 'Duplicate' },
    { kind: 'background', rawUrl: '../media/pattern.svg', visible: true },
    { kind: 'picture_source', rawUrl: '/media/mobile.jpg', media: '(max-width: 600px)' }
  ]);
  assert.equal(result.assets.length, 3);
  assert.equal(result.duplicates, 1);
  assert.deepEqual(result.assets[0], {
    kind: 'image', url: 'https://example.com/media/hero.jpg', queryStripped: true, alt: 'Hero',
    width: 1200, height: 600, visible: true, media: null
  });
  assert.equal(result.assets[2]?.media, '(max-width: 600px)');
});

test('unsafe or non-web asset references do not become evidence', () => {
  for (const value of [
    'data:image/png;base64,AA==', 'javascript:alert(1)', 'file:///etc/passwd',
    'http://localhost/image.png', 'http://127.0.0.1/a', 'http://10.1.2.3/x',
    'https://user:secret@example.com/image.png', 'https://[::1]/x', 'http://[not-ipv6]/',
    '', '   ', '#anchor', '?token=private', 'https://example.com/' + 'x'.repeat(2050)
  ]) {
    assert.equal(normalizeSourceAssetUrl(value, 'https://example.com/page'), null, value);
  }
  const result = buildSourceAssetInventory('https://example.com/', [
    { kind: 'image', rawUrl: 'data:image/svg+xml,AA' },
    { kind: 'image', rawUrl: '/ok.png' }
  ]);
  assert.equal(result.rejected, 1);
  assert.equal(result.assets.length, 1);
});

test('computed background URLs can be discovered without fetching them', () => {
  assert.deepEqual(extractCssBackgroundUrls('linear-gradient(red, blue), url("/hero.webp"),url(\'https://cdn.example.com/texture.png\')'), [
    '/hero.webp', 'https://cdn.example.com/texture.png'
  ]);
});

test('bounded inventory reports truncation and preserves original candidate count', () => {
  const candidates = Array.from({ length: 340 }, (_, i) => ({ kind: 'image' as const, rawUrl: '/image-' + i + '.png' }));
  const result = buildSourceAssetInventory('https://example.com/', candidates, 2);
  assert.equal(result.assets.length, 2);
  assert.equal(result.inspectedCandidates, 300);
  assert.equal(result.truncated, true);
});

test('absurd limit inputs are bounded instead of causing unbounded reports', () => {
  const candidates = Array.from({ length: 160 }, (_, i) => ({ kind: 'image' as const, rawUrl: '/image-' + i + '.png' }));
  const result = buildSourceAssetInventory('https://example.com/', candidates, Number.POSITIVE_INFINITY);
  assert.equal(result.assets.length, 120);
  assert.equal(result.truncated, true);
});

test('WordPress component hints reuse same-origin public paths and deduplicate slugs', () => {
  const data = buildWordPressAssetHints('https://example.com/page', [
    '/wp-content/themes/child-theme/style.css?secret=x',
    'https://example.com/wp-content/plugins/elementor/assets/a.js?ver=123',
    '/wp-content/plugins/elementor/assets/b.css',
    '/wp-content/plugins/woocommerce/a.js',
    '/blog/wp-content/themes/parent-theme/css/app.css',
    'https://cdn.example.com/wp-content/plugins/false/a.js'
  ]);
  assert.deepEqual(data.components, [
    { kind: 'plugin', slug: 'elementor' },
    { kind: 'plugin', slug: 'woocommerce' },
    { kind: 'theme', slug: 'child-theme' },
    { kind: 'theme', slug: 'parent-theme' }
  ]);
  assert.equal(data.truncated, false);
  assert.doesNotMatch(JSON.stringify(data), /secret=x|ver=123|cdn\.example/);
});

test('unsafe, spoofed and invalid paths do not become WordPress component hints', () => {
  const data = buildWordPressAssetHints('https://example.com/page', [
    'https://example.com.evil.test/wp-content/plugins/fake/a.js',
    'https://user:pass@example.com/wp-content/plugins/fake/a.js',
    'https://example.com:8443/wp-content/plugins/fake/a.js',
    '/a.js?redirect=/wp-content/plugins/fake/a.js',
    '/wp-content/plugins/%66ake/a.js',
    '/wp-content/plugins/../fake/a.js',
    '/wp-content/themes/unknown',
    'data:text/plain,wp-content/plugins/fake/a.js'
  ]);
  assert.deepEqual(data.components, []);
  assert.equal(data.inspectedReferences, 8);
});

test('bounded WordPress asset hints explicitly report truncation and never infer absent components', () => {
  const rows = Array.from({ length: 240 }, (_, i) => '/wp-content/plugins/p-' + i + '/a.js');
  const data = buildWordPressAssetHints('https://example.com/', rows);
  assert.equal(data.inspectedReferences, 200);
  assert.equal(data.components.length, 50);
  assert.equal(data.truncated, true);
  assert.equal(buildWordPressAssetHints('https://example.com/', [], true).truncated, true);
  assert.deepEqual(buildWordPressAssetHints('https://example.com/', []).components, []);
});
