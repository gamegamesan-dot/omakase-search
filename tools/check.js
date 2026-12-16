#!/usr/bin/env node
/*
 * LP の点検。公開の前に必ず通してください。
 *   node tools/build.js && node tools/check.js
 * 見ていること
 *   - 構造化データが本文と同じ文字・同じ金額か（質問、料金）
 *   - ページ内リンクの行き先、画像・動画のファイルがあるか、画像に alt と大きさがあるか
 *   - 数字の計算が合っているか（販売結果・1点もの・「たとえば」の例・カードの見本）
 *   - 古くなった言い回しや、利益を約束する言い方が入っていないか
 *   - タイトル・説明文・共有用の画像（1200×630）
 */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = 'https://gamegamesan-dot.github.io/omakase-search/';
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const errs = [], notes = [];
const must = (cond, msg) => { if (!cond) errs.push(msg); };
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const text = s => s.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, m => ENT[m] || m).replace(/\s+/g, ' ').trim();
const yen = s => { const m = /([+\-−]?)\s*¥\s*([\d,]+)/.exec(s); if (!m) return NaN; const v = +m[2].replace(/,/g, ''); return (m[1] === '-' || m[1] === '−') ? -v : v; };
const sec = id => { const m = new RegExp('<section[^>]*id="' + id + '"').exec(html); if (!m) { errs.push('#' + id + ' の節がありません'); return ''; } return html.slice(m.index, html.indexOf('</section>', m.index)); };
const body = html.slice(html.indexOf('<body'));
const visible = text(body.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, ''));

// ---------- 1. head
const title = (/<title>([^<]*)<\/title>/.exec(html) || [])[1] || '';
const desc = (/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || '';
must(title.includes('Omakase Search') && title.includes('せどり'), 'title に「Omakase Search」「せどり」が入っていません');
must([...title].length <= 45, 'title が長すぎます（' + [...title].length + '字。45字まで）');
must([...desc].length >= 70 && [...desc].length <= 140, 'description は70〜140字にしてください（今 ' + [...desc].length + '字）');
must(html.includes('<link rel="canonical" href="' + BASE + '">'), 'canonical が ' + BASE + ' ではありません');
must(html.includes('<meta property="og:url" content="' + BASE + '">'), 'og:url が違います');
const ogImg = (/<meta property="og:image" content="([^"]*)"/.exec(html) || [])[1] || '';
must(ogImg.startsWith(BASE), 'og:image は ' + BASE + ' から始まる URL にしてください');
const ogFile = path.join(ROOT, ogImg.replace(BASE, ''));
if (fs.existsSync(ogFile)) {
  const b = fs.readFileSync(ogFile); let w = 0, h = 0;
  for (let i = 2; i < b.length - 9;) { if (b[i] !== 0xFF) { i++; continue; } const mk = b[i + 1]; const len = b.readUInt16BE(i + 2);
    if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break; } i += 2 + len; }
  must(w === 1200 && h === 630, '共有用の画像は 1200×630 にしてください（今 ' + w + '×' + h + '）');
} else errs.push('共有用の画像がありません: ' + ogImg);

// ---------- 2. 構造化データ
const lds = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]);
must(lds.length === 1, '構造化データは1つのはずです（今 ' + lds.length + '）。node tools/build.js を実行してください');
let graph = [];
try { graph = JSON.parse(lds[0])['@graph']; } catch (e) { errs.push('構造化データが JSON として読めません: ' + e.message); }
const byType = t => graph.find(x => x['@type'] === t) || {};
const qaLd = (byType('FAQPage').mainEntity || []).map(q => [q.name, q.acceptedAnswer.text]);
const qaPage = [];
for (const m of sec('faq').matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)) qaPage.push([text(m[1]), text(m[2])]);
const whyStart = html.indexOf('<div class="why">');
if (whyStart > 0) for (const m of html.slice(whyStart, html.indexOf('</section>', whyStart)).matchAll(/<div><h3>([\s\S]*?)<\/h3><p>([\s\S]*?)<\/p><\/div>/g)) qaPage.push([text(m[1]), text(m[2])]);
must(JSON.stringify(qaLd) === JSON.stringify(qaPage), '構造化データの質問が本文と違います。node tools/build.js を実行してください');
must((sec('faq').match(/<details>/g) || []).length === (sec('faq').match(/<details><summary>[\s\S]*?<\/summary><p>[\s\S]*?<\/p><\/details>/g) || []).length, 'よくある質問に、決まった形（<details><summary>…</summary><p>…</p></details>）でない項目があります');
const plans = sec('plans');
const prices = [...plans.matchAll(/<td class="price[^"]*">¥([\d,]+)/g)].map(m => +m[1].replace(/,/g, ''));
const offers = (byType('Service').offers || []).map(o => +o.price);
must(prices.length === 3 && JSON.stringify(prices) === JSON.stringify(offers), '構造化データの料金が表と違います（表 ' + prices + '／データ ' + offers + '）');
const minPrice = Math.min(...prices);
must(desc.includes('月額' + minPrice.toLocaleString('en-US') + '円から'), '説明文の「月額◯円から」が、いちばん安いプラン（' + minPrice + '円）と合っていません');

// ---------- 3. リンク・ファイル
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
for (const m of html.matchAll(/href="#([^"]+)"/g)) must(ids.has(m[1]), 'ページ内リンク #' + m[1] + ' の行き先がありません');
for (const need of ['results', 'cases', 'owner', 'how', 'demo', 'plans', 'apply', 'faq']) must(ids.has(need), 'id="' + need + '" がありません（外からこの場所へのリンクがあります）');
const files = new Set();
for (const m of html.matchAll(/\s(?:src|poster)="([^"]+)"/g)) files.add(m[1]);
for (const m of html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g)) files.add(m[1]);
files.add('img/logo-512.png'); files.add('sitemap.xml');
for (const f of files) if (!/^https?:/.test(f)) must(fs.existsSync(path.join(ROOT, f)), 'ファイルがありません: ' + f);
for (const m of html.matchAll(/<img\b[^>]*>/g)) { const t = m[0];
  must(/\salt="[^"]+"/.test(t), '画像に alt がありません: ' + t.slice(0, 70));
  must(/\swidth="\d+"/.test(t) && /\sheight="\d+"/.test(t), '画像に width／height がありません: ' + t.slice(0, 70)); }
const ext = new Set([...html.matchAll(/(?:src|href)="(https?:\/\/[^"\/]+)/g)].map(m => m[1]));
const ALLOW = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://gamegamesan-dot.github.io', 'https://discord.gg', 'https://x.com', 'https://note.com', 'https://omakase-ship.myshopify.com'];
for (const h of ext) must(ALLOW.includes(h), '想定していない外部の行き先です: ' + h);
const invites = new Set([...html.matchAll(/https:\/\/discord\.gg\/[A-Za-z0-9]+/g)].map(m => m[0]));
must(invites.size === 1, 'Discord の招待リンクが ' + invites.size + ' 種類あります（1つにそろえてください）');
const sm = fs.existsSync(path.join(ROOT, 'sitemap.xml')) ? fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8') : '';
must(sm.includes('<loc>' + BASE + '</loc>'), 'sitemap.xml に ' + BASE + ' がありません');

// ---------- 4. 見出し用の書体
const h1 = text((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [])[1] || '');
const ft = decodeURIComponent((/family=Mochiy\+Pop\+One&text=([^&"]*)/.exec(html) || [])[1] || '');
for (const c of (h1 + '123').replace(/\s/g, '')) must(ft.includes(c), '見出し用の書体に「' + c + '」が入っていません。node tools/build.js を実行してください');

// ---------- 5. 数字
function cards(block) { const out = []; let i = 0;
  for (;;) { const hit = /<div class="case(?: [^"]*)?">/.exec(block.slice(i)); if (!hit) break; const a = i + hit.index; let d = 0, j = a; const re = /<div\b|<\/div>/g;
    for (;;) { re.lastIndex = j; const m = re.exec(block); if (!m) break; j = re.lastIndex; if (m[0] === '</div>') { if (--d === 0) break; } else d++; }
    out.push(block.slice(a, j)); i = j; }
  return out; }
const res = sec('results'), groups = res.split('<h3 class="res-grp">').slice(1).map(cards);
let units = 0, total = 0, n = 0; const signs = [];
for (const g of groups) { let pos = 0, neg = 0;
  for (const c of g) { n++; const name = text((/<h3>([\s\S]*?)<\/h3>/.exec(c) || [])[1] || '');
    const dd = [...c.matchAll(/<dd[^>]*>([\s\S]*?)<\/dd>/g)].map(m => yen(text(m[1])));
    const u = +((/aria-label="売れた個数 (\d+)個"/.exec(c) || [])[1] || NaN);
    must(dd.length === 4 && dd.every(Number.isFinite) && Number.isFinite(u), '販売結果のカードが読めません: ' + name);
    const [buy, sell, fee, diff] = dd;
    must(sell + fee - buy === diff, '販売結果「' + name + '」の差額が合いません（' + sell + ' ' + fee + ' − ' + buy + ' ≠ ' + diff + '）');
    must(/class="(gain|loss)"/.test(c) && (diff < 0) === /class="loss"/.test(c), '販売結果「' + name + '」の色（黒字／赤字）が差額と合いません');
    const shown = /<b>SOLD(?:<i> ×(\d+)<\/i>)?<\/b>/.exec(c); must(shown && +(shown[1] || 1) === u, '販売結果「' + name + '」の SOLD の数が合いません');
    units += u; total += diff * u; diff < 0 ? neg++ : pos++; }
  signs.push(g.length); }
const sum = [...res.matchAll(/<div><span>([^<]*)<\/span><b[^>]*>([^<]*)<\/b><\/div>/g)].reduce((o, m) => (o[m[1]] = m[2], o), {});
must(sum['仕入れた品'] === n + '点', '「仕入れた品」が ' + n + '点 ではありません');
must(sum['黒字・微妙・赤字'] === signs.join('・'), '「黒字・微妙・赤字」が ' + signs.join('・') + ' ではありません');
must(sum['売れた個数'] === units + '個', '「売れた個数」が ' + units + '個 ではありません');
must(yen(sum['差額の合計'] || '') === total, '「差額の合計」が ' + total + ' ではありません');
const one = cards(sec('cases'));
must(one.length >= 1, '1点もののカードがありません');
for (const c of one) { const name = text((/<h3>([\s\S]*?)<\/h3>/.exec(c) || [])[1] || '');
  const dd = [...c.matchAll(/<dd[^>]*>([\s\S]*?)<\/dd>/g)].map(m => yen(text(m[1]))); const [buy, sell, fee, diff] = dd;
  must(dd.length === 4 && dd.every(Number.isFinite), '1点もののカードが読めません: ' + name);
  must(fee === -Math.round(sell * 0.1), '1点もの「' + name + '」の手数料が売値の10%ではありません');
  must(sell + fee - buy === diff, '1点もの「' + name + '」の差額が合いません'); }
const flowAt = body.indexOf('<div class="flow"');
const flow = text(body.slice(flowAt, body.indexOf('flow-foot', flowAt)));
const fm = /([\d,]+)円（送料([\d,]+)円）.*?([\d,]+)円で売れた／手数料([\d,]+)円・発送([\d,]+)円.*?約 ([\d,]+)円/.exec(flow);
if (!fm) errs.push('「たとえば」の例の数字が読めません');
else { const v = fm.slice(1).map(s => +s.replace(/,/g, '')); const left = v[2] - v[3] - v[4] - v[0] - v[1];
  must(Math.abs(left - v[5]) < 10, '「たとえば」の例：手元に残るお金は ' + left + '円のはずです（表示 ' + v[5] + '円）');
  const slipAt = body.indexOf('class="slip"'); const slip = body.slice(slipAt, body.indexOf('slip-foot', slipAt)); const sd = [...slip.matchAll(/<dd[^>]*>([\s\S]*?)<\/dd>/g)].map(m => text(m[1]));
  const sBuy = yen(sd[0]), sAmz = yen(sd[1]), sLeft = yen(sd[2]), sGross = yen(sd[3]), pct = +((/（(\d+)%）/.exec(sd[3]) || [])[1]);
  must(sBuy === v[0], 'カードの見本の仕入れ価格が「たとえば」の例（' + v[0] + '円）と違います');
  const m9 = Math.round(sAmz * 0.9); must(Math.abs(m9 - m9 * 0.1 - sBuy - v[1] - v[4] - sLeft) <= 2, 'カードの見本：メルカリの手残りが計算と合いません');
  must(Math.round(sGross / sBuy * 100) === pct, 'カードの見本：粗利の%が合いません'); }

// ---------- 6. 言葉
const STALE = [['モニター希望', 'DM の言葉は「リスト希望」です'], ['先着10名', 'モニターは人数を決めていません'], ['準備中', '募集は始まっています'], ['3週間', 'モニターは72時間です'],
  [/リストが毎週|毎週\s*Discord|毎週届/, 'リストは「新しい商品が入ったとき」に届きます'], ['必ず儲か', '利益を約束する言い方はしません'], ['絶対に', '利益を約束する言い方はしません']];
const everything = html + '\n' + sm;
for (const [w, why] of STALE) must(!(w instanceof RegExp ? w.test(everything) : everything.includes(w)), '使わない言葉「' + (w.source || w) + '」があります（' + why + '）');
must(visible.includes('リスト希望') && visible.includes('72時間'), '「リスト希望」「72時間」の案内がありません');
must((visible.match(/保証するものではありません/g) || []).length >= 4, '「保証するものではありません」の注記が減っています');
must(!/<video[^>]*autoplay/.test(html), '自動で再生される動画があります（通信量が増えます）');

notes.push('質問 ' + qaPage.length + ' 件／販売結果 ' + n + ' 点・' + units + ' 個・合計 ' + (total >= 0 ? '+' : '−') + '¥' + Math.abs(total).toLocaleString('en-US') + '／1点もの ' + one.length + ' 点／title ' + [...title].length + ' 字／説明文 ' + [...desc].length + ' 字');
if (errs.length) { console.error('NG（' + errs.length + ' 件）\n- ' + errs.join('\n- ')); process.exit(1); }
console.log('OK  ' + notes.join('\n    '));
