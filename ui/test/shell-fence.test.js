// The pointer fence's geometry (shell-extension/.../fence.js), on the layouts
// it has to get right. The file is an ES module for GNOME Shell with no
// imports of its own, so it is loaded here from its text.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..', 'shell-extension', 'edgeline-companion@edgeline.dev', 'fence.js');

(async () => {
  const F = await import(`data:text/javascript;base64,${fs.readFileSync(SRC).toString('base64')}`);

  // The reference desk: a 5120x1440 screen with the Edge (2048x576 logical
  // at 125%) centred below it, and the dock hiding on that same border.
  const main = { x: 0, y: 0, width: 5120, height: 1440 };
  const edge = { x: 1538, y: 1440, width: 2048, height: 576 };

  {
    const borders = F.sharedBorders(edge, [main]);
    assert.deepStrictEqual(borders, [{ side: 'top', from: 1538, to: 3586, at: 1440 }]);
    const b = F.barrierFor(borders[0]);
    // One pixel INSIDE the Edge: a barrier on the border (y 1440) is where the
    // dock keeps its own, and only the closest barrier is ever hit.
    assert.deepStrictEqual(b, { x1: 1538, y1: 1441, x2: 3586, y2: 1441, allow: 'NEGATIVE_Y' });
    assert.ok(b.y1 > main.y + main.height, 'the fence must be further than a barrier on the border');
    assert.ok(F.contains(edge, b.x1, b.y1), 'and it stands on the Edge, not on the neighbour');
  }

  // A caught pointer goes back to the neighbour's last row, same column.
  {
    const borders = F.sharedBorders(edge, [main]);
    assert.deepStrictEqual(F.expelTarget(borders, 2000, 1440), { x: 2000, y: 1439 });
    assert.deepStrictEqual(F.expelTarget(borders, 2000, 1441), { x: 2000, y: 1439 }, 'the barrier line itself');
    assert.strictEqual(F.expelTarget(borders, 2000, 1439), null, 'the neighbour is left alone');
    assert.strictEqual(F.expelTarget(borders, 2000, 1442), null, 'deeper on the Edge is not the fence strip');
    assert.strictEqual(F.expelTarget(borders, 1000, 1440), null, 'beside the Edge there is no screen to be on');
    const out = F.expelTarget(borders, 2000, 1441);
    assert.ok(F.contains(main, out.x, out.y) && !F.contains(edge, out.x, out.y));
  }

  // All four sides: the barrier is inside the Edge, lets the pointer out only,
  // and a caught pointer lands on the neighbour.
  {
    const e = { x: 1000, y: 1000, width: 400, height: 300 };
    const sides = {
      top: { x: 1000, y: 700, width: 400, height: 300 },
      bottom: { x: 1000, y: 1300, width: 400, height: 300 },
      left: { x: 600, y: 1000, width: 400, height: 300 },
      right: { x: 1400, y: 1000, width: 400, height: 300 },
    };
    const allow = { top: 'NEGATIVE_Y', bottom: 'POSITIVE_Y', left: 'NEGATIVE_X', right: 'POSITIVE_X' };
    for (const [side, m] of Object.entries(sides)) {
      const borders = F.sharedBorders(e, [m]);
      assert.strictEqual(borders.length, 1, side);
      assert.strictEqual(borders[0].side, side);
      const b = F.barrierFor(borders[0]);
      assert.strictEqual(b.allow, allow[side], side);
      const mid = { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 };
      assert.ok(F.contains(e, mid.x, mid.y), `${side}: barrier inside the Edge`);
      assert.ok(!F.contains(m, mid.x, mid.y), `${side}: barrier not on the neighbour`);
      const out = F.expelTarget(borders, mid.x, mid.y);
      assert.ok(out, `${side}: a pointer on the barrier is expelled`);
      assert.ok(F.contains(m, out.x, out.y), `${side}: onto the neighbour`);
      assert.strictEqual(F.expelTarget(borders, out.x, out.y), null, `${side}: and stays there`);
    }
    // All four at once, and a screen that only touches a corner shares nothing.
    assert.strictEqual(F.sharedBorders(e, Object.values(sides)).length, 4);
    assert.deepStrictEqual(F.sharedBorders(e, [{ x: 1400, y: 1300, width: 100, height: 100 }]), []);
    assert.deepStrictEqual(F.sharedBorders(e, [{ x: 5000, y: 0, width: 100, height: 100 }]), []);
  }

  // A neighbour that covers only part of a side fences only that part.
  {
    const e = { x: 0, y: 1000, width: 2000, height: 500 };
    const m = { x: 500, y: 0, width: 800, height: 1000 };
    const [b] = F.sharedBorders(e, [m]);
    assert.deepStrictEqual(b, { side: 'top', from: 500, to: 1300, at: 1000 });
    assert.strictEqual(F.expelTarget([b], 499, 1000), null);
    assert.strictEqual(F.expelTarget([b], 1300, 1000), null);
    assert.deepStrictEqual(F.expelTarget([b], 1299, 1000), { x: 1299, y: 999 });
  }

  // A pointer already on the Edge when the fence goes up leaves by the
  // nearest shared border.
  {
    const borders = F.sharedBorders(edge, [main]);
    assert.deepStrictEqual(F.evictTarget(edge, borders, 2500, 1800), { x: 2500, y: 1439 });
    assert.strictEqual(F.evictTarget(edge, borders, 2500, 700), null, 'not on the Edge: stays');
    assert.strictEqual(F.evictTarget(edge, [], 2500, 1800), null, 'no neighbour: nowhere to go');
    const e = { x: 1000, y: 1000, width: 400, height: 300 };
    const both = F.sharedBorders(e, [{ x: 1000, y: 700, width: 400, height: 300 }, { x: 1400, y: 1000, width: 400, height: 300 }]);
    assert.deepStrictEqual(F.evictTarget(e, both, 1390, 1200), { x: 1400, y: 1200 }, 'the right border is nearer');
    assert.deepStrictEqual(F.evictTarget(e, both, 1100, 1010), { x: 1100, y: 999 }, 'the top border is nearer');
  }

  // The cursor's picture: a 24px arrow with its hotspot at the tip.
  {
    const at = (x, y) => F.spriteRect(x, y, 0, 0, 24, 24);
    // Far above the border: nothing to do.
    assert.strictEqual(F.overhangDistance(edge, at(2000, 1000)), 1440 - 1024);
    // 24 rows above the border the arrow just reaches it, without overlap.
    assert.strictEqual(F.overhangDistance(edge, at(2000, 1416)), 0);
    assert.ok(!F.intersects(at(2000, 1416), edge));
    assert.ok(F.intersects(at(2000, 1417), edge), 'one row lower it spills');
    // On the last row all but one row of the arrow would be on the Edge:
    // only that first row is kept.
    assert.deepStrictEqual(F.spriteClip(at(2000, 1439), main), { x: 0, y: 0, width: 24, height: 1 });
    assert.deepStrictEqual(F.spriteClip(at(2000, 1420), main), { x: 0, y: 0, width: 24, height: 20 });
    // Beside the Edge's corner the arrow hangs over empty space, not the Edge.
    assert.ok(F.overhangDistance(edge, at(1000, 1439)) > 0);
    // A centred hotspot (a text cursor) is clipped the same way.
    const ibeam = F.spriteRect(2000, 1439, 12, 12, 24, 24);
    assert.deepStrictEqual(F.spriteClip(ibeam, main), { x: 0, y: 0, width: 24, height: 13 });
    // Nothing of it on the pointer's screen: nothing drawn.
    assert.strictEqual(F.spriteClip(at(2000, 1440), main), null);
  }

  console.log('shell-fence: ok');
})().catch((e) => { console.error(e); process.exit(1); });
