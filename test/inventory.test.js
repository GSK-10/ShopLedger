var test = require('node:test');
var assert = require('node:assert/strict');
var inventory = require('../lib/inventory');
var orders = require('../lib/orders');

function product(stock, reserved) {
  return {
    id: 1, sku: 'RICE-001', name: 'Rice', hsn: '1006',
    price: 100, stock: stock, reserved: reserved
  };
}

// Match the line item shape built by POST /api/orders, including id (not productId).
function lineItem(p, qty) {
  return { id: p.id, sku: p.sku, name: p.name, hsn: p.hsn, price: p.price, qty: qty };
}

test('exact sellable purchases succeed and cancellation restores stock exactly once', function () {
  var p = product(4, 3);
  var items = [lineItem(p, 1)];
  var canBuyLast = inventory.check([p], items);
  var cannotBuyMore = inventory.check([p], [lineItem(p, 2)]);
  var duplicateProduct = product(6, 3);
  var cannotBuyMoreAcrossLines = inventory.check([duplicateProduct], [
    lineItem(duplicateProduct, 2), lineItem(duplicateProduct, 2)
  ]);
  var db = {
    products: [p],
    orders: [{ id: 1001, status: 'pending', paymentMode: 'cash', items: items }]
  };
  inventory.reserve(db.products, items);
  var afterReserve = { stock: p.stock, reserved: p.reserved };
  var firstCancel = orders.cancel(db, 1001, 'First cancellation');
  var afterFirstCancel = { stock: p.stock, reserved: p.reserved };
  var secondCancel = orders.cancel(db, 1001, 'Second cancellation');

  assert.deepStrictEqual({
    canBuyLast: canBuyLast.ok,
    cannotBuyMore: cannotBuyMore.ok,
    cannotBuyMoreAcrossLines: cannotBuyMoreAcrossLines.ok,
    afterReserve: afterReserve,
    firstCancel: firstCancel.ok,
    afterFirstCancel: afterFirstCancel,
    secondCancel: secondCancel,
    afterSecondCancel: { stock: p.stock, reserved: p.reserved },
    reason: db.orders[0].cancelReason
  }, {
    canBuyLast: true, cannotBuyMore: false, cannotBuyMoreAcrossLines: false,
    afterReserve: { stock: 3, reserved: 3 },
    firstCancel: true,
    afterFirstCancel: { stock: 4, reserved: 3 },
    secondCancel: { ok: false, error: 'Order #1001 is already cancelled' },
    afterSecondCancel: { stock: 4, reserved: 3 },
    reason: 'First cancellation'
  });
});

[
  { label: 'stock 1 reserved 0', stock: 1, reserved: 0 },
  { label: 'stock 4 reserved 3', stock: 4, reserved: 3 }
].forEach(function (example) {
  [1, 2, 0].forEach(function (qty) {
    var outcome = qty === 0 ? 'accepts zero quantity' : (qty === 1 ? 'accepts quantity 1' : 'rejects quantity 2');
    test('CURRENT BEHAVIOUR: ' + example.label + ' with sellable 1 ' + outcome, function () {
      var p = product(example.stock, example.reserved);
      var items = [lineItem(p, qty)];
      assert.strictEqual(inventory.getSellableStock(p), 1);
      assert.deepStrictEqual(inventory.check([p], items), qty <= 1 ? { ok: true } : {
        ok: false, msg: 'Rice is out of stock (1 sellable available)'
      });
      assert.deepStrictEqual(p, product(example.stock, example.reserved));
      assert.deepStrictEqual(items, [lineItem(p, qty)]);
    });
  });
});

test('CURRENT BEHAVIOUR: reserve reduces stock and pending cancellation restores it', function () {
  var p = product(6, 3);
  var items = [lineItem(p, 2)];
  var db = { products: [p], orders: [] };
  var snapshots = [];

  function record(stage) {
    snapshots.push({
      stage: stage, stock: p.stock, reserved: p.reserved,
      sellable: inventory.getSellableStock(p)
    });
  }

  record('before order');
  assert.deepStrictEqual(inventory.check(db.products, items), { ok: true });
  inventory.reserve(db.products, items);
  record('after reserve');
  var order = {
    id: 1001, status: 'pending', paymentMode: 'cash',
    customer: 'Walk-in', customerId: null, items: items
  };
  db.orders.push(order);

  var result = orders.cancel(db, order.id, 'Customer cancelled');
  record('after cancel');

  assert.deepStrictEqual(snapshots, [
    { stage: 'before order', stock: 6, reserved: 3, sellable: 3 },
    { stage: 'after reserve', stock: 4, reserved: 3, sellable: 1 },
    { stage: 'after cancel', stock: 6, reserved: 3, sellable: 3 }
  ]);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.order, order);
  assert.strictEqual(order.status, 'cancelled');
  assert.strictEqual(order.cancelReason, 'Customer cancelled');
  assert.match(order.cancelledAt, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.deepStrictEqual(order.items, [{
    id: 1, sku: 'RICE-001', name: 'Rice', hsn: '1006', price: 100, qty: 2
  }]);
  assert.deepStrictEqual(p, product(6, 3));
});
