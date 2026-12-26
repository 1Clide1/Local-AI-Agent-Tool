import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeChange, describePage, findOnPage } from '../src/server/agents/pageText.js';

const links = Array.from({ length: 60 }, (_, i) => `        - link "Category ${i + 1}" [ref=e${100 + i}] [cursor=pointer]:\n          - /url: /c/${i}`).join('\n');
const PAGE = `- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - navigation [ref=e3]:
      - list [ref=e4]:
${links}
  - main [ref=e5]:
    - heading "Trail Backpack" [level=1] [ref=e6]
    - paragraph [ref=e7]: "Price: $20"
    - button "Add to cart" [ref=e8] [cursor=pointer]`;

test('keeps texts and everything usable, and cuts long menus', () => {
  const { text } = describePage(PAGE);
  assert.match(text, /heading "Trail Backpack"/);
  assert.match(text, /"Price: \$20"/);
  assert.match(text, /button "Add to cart" \[ref=e8\]/);
  assert.match(text, /50 more links in menus/);
  assert.doesNotMatch(text, /\/url|cursor|ref=e7|Category 40/);
  assert.ok(text.length < PAGE.length / 5, `${text.length} of ${PAGE.length}`);
});

test('sections that open and clickable boxes keep their ref', () => {
  const { text } = describePage('- main:\n  - group [ref=e1]:\n    - generic [ref=e2]: Technical details\n    - paragraph [ref=e3]: "Article number: SK-1"\n  - generic [ref=e4] [cursor=pointer]: Choose a size\n  - generic [ref=e5]: Only a text');
  assert.match(text, /clickable \[ref=e2\]: Technical details/);
  assert.match(text, /clickable \[ref=e4\]: Choose a size/);
  assert.match(text, /Only a text/);
  assert.doesNotMatch(text, /ref=e[35]/);
});

test('finds hidden links by a word', () => {
  assert.match(findOnPage(PAGE, 'category 40'), /link "Category 40" \[ref=e139\]/);
  assert.match(findOnPage(PAGE, 'category'), /\(20 more\)/);
});

test('says only what is new, unless most of the page is', () => {
  const before = describePage(PAGE).lines;
  const after = describePage(PAGE.replace('button "Add to cart" [ref=e8]', 'button "In your cart" [ref=e8]')).lines;
  assert.match(describeChange(before, after) ?? '', /New or changed on this page:\n\s*button "In your cart" \[ref=e8\]\n\n[\s\S]*1 lines that disappeared/);
  assert.match(describeChange(before, before) ?? '', /Nothing on the page changed/);
  assert.equal(describeChange(before, describePage('- main:\n  - heading "Another page"\n  - text: Hello').lines), undefined);
});
