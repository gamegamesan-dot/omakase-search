#!/usr/bin/env node
/*
 * LP（index.html）の「検索・AI 向けの部分」を、本文から作り直します。
 *   node tools/build.js
 * やること
 *   1. 構造化データ（JSON-LD）：よくある質問・料金プラン・運営者の情報を、本文の文字から作る
 *   2. 見出し用の書体：h1 と数字に使う文字だけを読み込む URL にする
 *   3. sitemap.xml の更新日
 * 本文（質問・料金・見出し）を直したら、このあと `node tools/check.js` まで実行してください。
 */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = 'https://gamegamesan-dot.github.io/omakase-search/';
const SAME_AS = ['https://x.com/omakase_bottsun', 'https://note.com/omakase_bottsun'];
const file = path.join(ROOT, 'index.html');
let html = fs.readFileSync(file, 'utf8');

const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const text = s => s.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, m => ENT[m] || m).replace(/\s+/g, ' ').trim();
const meta = name => { const m = new RegExp('<meta name="' + name + '" content="([^"]*)"').exec(html); if (!m) throw new Error('meta ' + name + ' が見つかりません'); return m[1]; };
const part = (startRe, endStr) => { const m = startRe.exec(html); if (!m) throw new Error(startRe + ' が見つかりません'); const e = html.indexOf(endStr, m.index); return html.slice(m.index, e); };

// --- よくある質問（#faq の <details>）と、運営者欄の「なぜ」2つ
const faqSec = part(/<section[^>]*id="faq"/, '</section>');
const qa = [];
for (const m of faqSec.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)) qa.push([text(m[1]), text(m[2])]);
if (qa.length < 5) throw new Error('よくある質問が ' + qa.length + ' 件しか読めません（<details><summary>…</summary><p>…</p></details> の形で書いてください）');
const whySec = part(/<div class="why">/, '</section>');
for (const m of whySec.matchAll(/<div><h3>([\s\S]*?)<\/h3><p>([\s\S]*?)<\/p><\/div>/g)) qa.push([text(m[1]), text(m[2])]);

// --- 料金プラン（#plans の表）
const planSec = part(/<section[^>]*id="plans"/, '</section>');
const names = [...planSec.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].filter(m => !m[1].includes('class="vh"')).map(m => text(m[1].replace(/<span class="tag">[\s\S]*?<\/span>/, '')));
const prices = [...planSec.matchAll(/<td class="price[^"]*">¥([\d,]+)/g)].map(m => +m[1].replace(/,/g, ''));
if (names.length !== 3 || prices.length !== 3) throw new Error('料金表が読めません: ' + JSON.stringify({ names, prices }));

const graph = [
  { '@type': 'WebSite', '@id': BASE + '#website', url: BASE, name: 'Omakase Search', alternateName: 'サーチ不要せどり', inLanguage: 'ja', description: meta('description'), publisher: { '@id': BASE + '#org' } },
  { '@type': 'Organization', '@id': BASE + '#org', name: 'Omakase Search', url: BASE, logo: BASE + 'img/logo-512.png', founder: { '@type': 'Person', name: 'ぼっつん' }, sameAs: SAME_AS },
  { '@type': 'Service', '@id': BASE + '#service', name: 'Omakase Search', serviceType: 'せどりの仕入れ会員サービス（商品リストの配信と会員専用ストア）', url: BASE,
    description: meta('description'), provider: { '@id': BASE + '#org' }, areaServed: { '@type': 'Country', name: 'JP' },
    offers: names.map((n, i) => ({ '@type': 'Offer', name: n + 'プラン', price: String(prices[i]), priceCurrency: 'JPY', url: BASE + '#plans',
      priceSpecification: { '@type': 'UnitPriceSpecification', price: String(prices[i]), priceCurrency: 'JPY', unitCode: 'MON', valueAddedTaxIncluded: true } })) },
  { '@type': 'FAQPage', '@id': BASE + '#faq', inLanguage: 'ja', mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }
];
const ld = '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c') + '</script>';
const re = /(<!-- JSONLD:START[^>]*-->)[\s\S]*?(<!-- JSONLD:END -->)/;
if (!re.test(html)) throw new Error('JSONLD の目印が index.html にありません');
html = html.replace(re, (_, a, b) => a + '\n' + ld + '\n' + b);

// --- 見出し用の書体：h1 の文字と、手順の数字だけ
const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html); if (!h1) throw new Error('h1 がありません');
const chars = [...new Set((text(h1[1]) + '123').replace(/\s/g, ''))].sort().join('');
const fre = /(family=Mochiy\+Pop\+One&text=)[^&"]*(&display=swap)/;
if (!fre.test(html)) throw new Error('見出し用の書体の読み込みが見つかりません');
html = html.replace(fre, (_, a, b) => a + encodeURIComponent(chars) + b);

fs.writeFileSync(file, html);

// --- sitemap.xml
const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'),
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>' + BASE + '</loc><lastmod>' + today + '</lastmod></url>\n</urlset>\n');

console.log('OK: 質問 ' + qa.length + ' 件・プラン ' + names.map((n, i) => n + ' ¥' + prices[i].toLocaleString()).join(' / ') + '・見出しの文字「' + chars + '」・sitemap ' + today);
