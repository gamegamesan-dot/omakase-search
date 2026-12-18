#!/usr/bin/env node
/*
 * LP（index.html）の「販売結果」（id="results"）を、data/results.json から作り直します。
 *   node tools/results.js          … data/results.json → index.html
 *   node tools/results.js --init   … いまの index.html のカードを data/results.json に書き出す（最初の1回だけ）
 * 並び　：黒字／微妙／赤字に分け、それぞれ「最後に売れた日」が新しい順。
 * 見せる数：黒字 4・微妙 2・赤字 2。それより古い品は「すべて見る」に畳む（累計の数字には入る）。
 * 分け方：差額（売れた値段 − 手数料 − 仕入れ値・1個あたり）が 0 未満＝赤字、0〜299円＝微妙、300円以上＝黒字。
 * 品を足すとき：data/results.json の items に1件足し、写真（正方形 600×600）を img/ に置く。
 * このあと必ず node tools/build.js と node tools/check.js を実行してください。
 */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), FILE = path.join(ROOT, 'index.html'), DATA = path.join(ROOT, 'data', 'results.json');
const SHOW = { gain: 4, flat: 2, loss: 2 }, FLAT_UNDER = 300;
const GROUPS = [
  ['gain', '黒字', '売れた値段から手数料と仕入れ値を引いて、利益が残った品', 'res-g res-g-wide'],
  ['flat', '微妙', '利益がほとんど残らなかった品', 'res-g'],
  ['loss', '赤字', '手数料と仕入れ値を引くと、マイナスになった品', 'res-g'],
];
const START = '<!-- RESULTS:START（tools/results.js が data/results.json から作ります。手で直さない） -->', END = '<!-- RESULTS:END -->';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const yen = n => '¥' + Math.abs(n).toLocaleString('en-US');
const signed = n => (n < 0 ? '−' : '+') + yen(n);
const diffOf = x => x.sell - x.fee - x.buy;
const kindOf = x => { const d = diffOf(x); return d < 0 ? 'loss' : d < FLAT_UNDER ? 'flat' : 'gain'; };
let html = fs.readFileSync(FILE, 'utf8');
const a0 = html.indexOf('<section class="sec sec-lite" id="results">'); if (a0 < 0) throw new Error('id="results" が見つかりません');
const a1 = html.indexOf('</section>', a0), sec = html.slice(a0, a1);

if (process.argv.includes('--init')) {
  if (fs.existsSync(DATA)) throw new Error('data/results.json がもうあります（上書きしません）');
  const num = s => Number(s.replace(/[^\d]/g, '')), items = [];
  for (const m of sec.matchAll(/<div class="case"><div class="pic"><img src="([^"]+)"[^>]*alt="([^"]*)"[^>]*><span class="sold" role="img" aria-label="売れた個数 (\d+)個">[\s\S]*?<h3>([\s\S]*?)<\/h3><p class="cond"><span class="nw">([^<]*)<\/span> ／ <span class="nw">([^<]*?) 仕入れ → ([^<]*?) 売れた<\/span> ／ <span class="nw">([^<]*?) で\d+個<\/span><\/p><dl><dt>仕入れ値<\/dt><dd>([^<]*)<\/dd><dt>売れた値段[\s\S]*?<dd>([^<]*)<\/dd><dt>手数料[\s\S]*?<dd>([^<]*)<\/dd>/g)) {
    const [, img, , units, name, kind, bought, sold, where, buy, sell, fee] = m;
    const last = [...sold.matchAll(/(\d{1,2})\/(\d{1,2})/g)].pop();
    items.push({ img, name: unesc(name), kind, bought, sold, last: '2026-' + String(last[1]).padStart(2, '0') + '-' + String(last[2]).padStart(2, '0'), where, units: +units, buy: num(buy), sell: num(sell), fee: num(fee) });
  }
  const asOf = /(\d{4})年(\d{1,2})月(\d{1,2})日時点/.exec(sec);
  fs.writeFileSync(DATA, JSON.stringify({ asOf: asOf[1] + '-' + asOf[2].padStart(2, '0') + '-' + asOf[3].padStart(2, '0'), items }, null, 1) + '\n');
  console.log('data/results.json に ' + items.length + ' 件を書き出しました'); process.exit(0);
}

const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
for (const x of data.items) {
  for (const k of ['img', 'name', 'kind', 'bought', 'sold', 'last', 'where']) if (!x[k]) throw new Error('「' + (x.name || '?') + '」に ' + k + ' がありません');
  for (const k of ['units', 'buy', 'sell', 'fee']) if (!Number.isInteger(x[k]) || x[k] < 0) throw new Error('「' + x.name + '」の ' + k + ' が数字ではありません');
  if (x.units < 1) throw new Error('「' + x.name + '」の個数が 0 です');
  if (!fs.existsSync(path.join(ROOT, x.img))) throw new Error('写真がありません: ' + x.img);
}
const card = x => { const d = diffOf(x);
  return '<div class="case"><div class="pic"><img src="' + esc(x.img) + '" width="600" height="600" alt="' + esc(x.name) + '（商品写真）" loading="lazy" decoding="async"><span class="sold" role="img" aria-label="売れた個数 ' + x.units + '個"><b>SOLD' + (x.units > 1 ? '<i> ×' + x.units + '</i>' : '') + '</b></span></div>'
    + '<h3>' + esc(x.name) + '</h3><p class="cond"><span class="nw">' + esc(x.kind) + '</span> ／ <span class="nw">' + esc(x.bought) + ' 仕入れ → ' + esc(x.sold) + ' 売れた</span> ／ <span class="nw">' + esc(x.where) + ' で' + x.units + '個</span></p>'
    + '<dl><dt>仕入れ値</dt><dd>' + yen(x.buy) + '</dd><dt>売れた値段<span class="sub">（1個あたり）</span></dt><dd>' + yen(x.sell) + '</dd><dt>手数料<span class="sub">（販売＋FBA）</span></dt><dd>−' + yen(x.fee) + '</dd>'
    + '<dt>差額<span class="sub">（送料・梱包は別）</span></dt><dd class="' + (d < 0 ? 'loss' : 'gain') + '">' + signed(d) + '</dd></dl></div>'; };
const by = { gain: [], flat: [], loss: [] };
for (const x of data.items) by[kindOf(x)].push(x);
for (const k in by) by[k].sort((p, q) => q.last.localeCompare(p.last) || p.name.localeCompare(q.name, 'ja'));
const units = data.items.reduce((s, x) => s + x.units, 0), total = data.items.reduce((s, x) => s + diffOf(x) * x.units, 0);
const [y, mo, da] = data.asOf.split('-').map(Number);
const list = (xs, pad) => xs.map(x => pad + card(x)).join('\n');
let out = START + '\n    <div class="res-sum">\n      <div><span>仕入れた品</span><b>' + data.items.length + '点</b></div>\n      <div><span>黒字・微妙・赤字</span><b>' + GROUPS.map(g => by[g[0]].length).join('・') + '</b></div>\n'
  + '      <div><span>売れた個数</span><b>' + units + '個</b></div>\n      <div><span>差額の合計</span><b class="' + (total < 0 ? 'loss' : 'gain') + '">' + signed(total) + '</b></div>\n    </div>\n'
  + '    <p class="res-src">運営者の販売管理の記録（Amazon の注文）から。' + y + '年' + mo + '月' + da + '日時点・発送済みの注文だけ。</p>\n    <div class="res-groups">\n';
for (const [k, label, note, cls] of GROUPS) {
  const xs = by[k], top = xs.slice(0, SHOW[k]), rest = xs.slice(SHOW[k]);
  out += '      <div class="' + cls + '">\n        <h3 class="res-grp"><span>' + label + '</span><small>' + note + '</small></h3>\n';
  out += top.length ? '        <div class="cases">\n' + list(top, '          ') + '\n        </div>\n' : '        <p class="res-none">いまのところ、ありません。</p>\n';
  if (rest.length) out += '        <details class="res-more"><summary>' + label + 'の品をすべて見る（あと' + rest.length + '点）</summary>\n          <div class="cases">\n' + list(rest, '            ') + '\n          </div>\n        </details>\n';
  out += '      </div>\n';
}
out += '    </div>\n    ' + END;
let next;
if (sec.includes(START)) next = sec.slice(0, sec.indexOf(START)) + out + sec.slice(sec.indexOf(END) + END.length);
else { const s = sec.indexOf('<div class="res-sum">'), e = sec.indexOf('<p class="fine">', s); if (s < 0 || e < 0) throw new Error('販売結果の欄の形が変わっています'); next = sec.slice(0, s) + out + '\n    ' + sec.slice(e); }
fs.writeFileSync(FILE, html.slice(0, a0) + next + html.slice(a1));
console.log('販売結果：' + data.items.length + '点（' + GROUPS.map(g => g[1] + ' ' + by[g[0]].length).join('・') + '）／' + units + '個／合計 ' + signed(total) + '／' + data.asOf + ' 時点');
