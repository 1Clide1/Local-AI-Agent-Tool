import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { LEAD, TeamBoard } from '../src/server/agents/teamBoard.js';

const FOLDER = path.resolve('work');
const at = (name: string) => path.join(FOLDER, name);

function team(): TeamBoard {
  const board = new TeamBoard(FOLDER);
  board.join('a', 'Write add.js', 'A function add', ['add.js']);
  board.join('b', 'Write mul.js', 'A function mul', ['mul.js']);
  board.join('c', 'Write test.js', 'Tests for both');
  return board;
}

test('everybody knows who else is there, and whose files are whose', () => {
  const text = team().about('c');
  assert.match(text, /"Write add\.js": A function add Its files: add\.js\./);
  assert.match(text, /"Write mul\.js"/);
  assert.doesNotMatch(text, /"Write test\.js"/);
  const alone = new TeamBoard(FOLDER);
  alone.join('a', 'Alone', 'x');
  assert.equal(alone.about('a'), '');
});

test('nobody changes the files of the others, with tools or with commands', () => {
  const board = team();
  assert.match(board.conflict('c', 'Write', { file_path: at('add.js') }) ?? '', /belongs to "Write add\.js"/);
  assert.match(board.conflict('c', 'Edit', { file_path: 'mul.js' }) ?? '', /belongs to "Write mul\.js"/);
  assert.equal(board.conflict('a', 'Write', { file_path: at('add.js') }), undefined);
  for (const command of ["cat > add.js << 'EOF'", 'rm mul.js', 'sed -i s/a/b/ add.js', "node -e \"fs.writeFileSync('mul.js', '')\""]) assert.ok(board.conflict('c', 'Bash', { command }), command);
  // Reading and running them is what a test does.
  for (const command of ['node test.js', 'cat add.js', 'node -e "require(\'./mul.js\')"', 'echo hi > notes.txt']) assert.equal(board.conflict('c', 'Bash', { command }), undefined, command);
});

test('a new file belongs to whoever made it, until they are finished', () => {
  const board = team();
  board.changed('c', at('test.js'));
  assert.ok(board.conflict('a', 'Write', { file_path: at('test.js') }));
  board.finish('c', 'All tests pass');
  assert.equal(board.conflict('a', 'Write', { file_path: at('test.js') }), undefined);
});

test('hears what the others did, each thing once and nothing about itself', () => {
  const board = team();
  board.changed('a', at('add.js'));
  board.changed('a', at('add.js'));
  board.finish('a', 'add.js exports\nadd(a, b)');
  const news = board.newsFor('c') ?? '';
  assert.match(news, /"Write add\.js" changed add\.js\.\n- "Write add\.js" is finished: add\.js exports add\(a, b\)/);
  assert.equal(news.split('\n').length, 3);
  assert.equal(board.newsFor('c'), undefined);
  assert.equal(board.newsFor('a'), undefined);
});

test('the main agent hears what the user says while it works', () => {
  const board = team();
  board.join(LEAD, 'Main agent', 'Leads');
  assert.equal(board.hasOrders(LEAD), false);
  board.order(LEAD, 'Use blue.');
  board.order(LEAD, 'And add a logo.');
  assert.equal(board.hasOrders(LEAD), true);
  assert.match(board.newsFor(LEAD) ?? '', /The user says, and this counts more than your plan: Use blue\. And add a logo\./);
  assert.equal(board.hasOrders(LEAD), false);
});
