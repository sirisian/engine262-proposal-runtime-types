import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('each activation, parameter, var, catch and loop iteration owns distinct cells', () => {
  const h = mount(`function make(n, {x} = {x: n}, d = n) {
      var y = n;
      try { throw n; } catch (e) {
        @memo const total = n + x + y + e + d;
        const current = total;
        n++; y++; e++; d++; x++;
        return [current, () => total, () => { n++; }, n > 2 ? make(1) : null];
      }
    }
    const a = make(2), b = make(4);
    a[2](); out.push(a[0], a[1](), a[3][1](), b[1]());
    const pulls = [];
    for (let i = 0; i < 3; i++) {
      @memo const local = i * 2;
      pulls.push(() => local);
    }
    out.push(...pulls.map(f => f()));`);
  expect(h.sample()).toEqual([10, 16, 10, 25, 0, 2, 4]);
});

test('a caught TDZ read wakes on initialization, shadowing and indirect eval follow resolution', () => {
  const h = mount(`function read() { try { return late; } catch (e) { return "waiting"; } }
    @memo const delayed = read();
    out.push(delayed);
    let late = 7;
    out.push(delayed);
    let local = 2;
    @memo const total = eval("local") + (0, eval)("local + ambient + other");
    out.push(total);
    { let local = 1000; out.push(total); }
    local++; out.push(total);
    globalThis.read = () => total;`, 'let local = 10; let ambient = 3; var other = 4;');
  h.command('ambient++; out.push(read()); other++; out.push(read());');
  expect(h.sample()).toEqual(['waiting', 7, 19, 19, 20, 21, 22]);
});

test('mapped parameter and arguments disconnect after deletion', () => {
  const h = mount(`const pair = make(3);
    @memo const result = [pair.read(), pair.args[0]];
    out.push(result);
    pair.args[0] = 5; out.push(result);
    pair.write(8); out.push(result);
    delete pair.args[0]; out.push(result);
    pair.args[0] = 11; out.push(result);
    pair.write(13); out.push(result);`,
  'function make(x) { return {args: arguments, read: () => x, write: n => x = n}; }');
  expect(h.sample()).toEqual([[3, 3], [5, 5], [8, 8], [8, null], [8, 11], [13, 11]]);
});

test('a reference observes both target replacement and write-through, even on an equal rebind', () => {
  const h = mount(`let x = 7, y = 7;
    let ref current = x;
    @memo const result = { value: current };
    const a = result;
    ref current = y;
    const b = result;
    x = 10; out.push(a !== b, b === result);
    current = 12; out.push(result.value, y, x);`);
  expect(h.sample()).toEqual([true, true, 12, 12, 10]);
});
