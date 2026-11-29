var test = require('node:test');
var assert = require('node:assert/strict');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');

test('invoice matches checkout HSN slabs, capped pre-tax discount and line rounding', function () {
  var orders = [
    {
      id: 1004,
      coupon: 'SAVE10',
      items: [
        { name: 'Groundnut oil', sku: 'OIL-002', price: 1120, qty: 2, hsn: '1508' }
      ]
    },
    {
      coupon: 'SAVE10',
      items: [
        { name: 'Rice', price: 200.01, qty: 2, hsn: '1006' },
        { name: 'Ghee', price: 100.03, qty: 2, hsn: '0405' },
        { name: 'Tea', price: 50.05, qty: 1, hsn: '0902' }
      ]
    }
  ];

  orders.forEach(function (order) {
    var billed = pricing.computeTotals(order.items, order.coupon);
    var actual = invoice.computeInvoiceFigures(order);

    ['subtotal', 'discount', 'tax', 'cgst', 'sgst', 'total'].forEach(function (field) {
      assert.strictEqual(actual[field], billed[field], field + ' must match checkout');
    });
    assert.deepStrictEqual(actual.rows, billed.lines.map(function (line, index) {
      var item = order.items[index];
      return {
        name: item.name, sku: item.sku || '-', hsn: item.hsn || '-',
        qty: item.qty, price: item.price, gstPercent: line.gstPercent,
        line: line.gross, lineTax: line.tax
      };
    }));

    order.total = billed.total;
    var html = invoice.render(order);
    assert.ok(html.includes('₹' + billed.total.toFixed(2)));
    assert.ok(!html.includes('Accountant Reconciliation Notice'));
  });
  assert.strictEqual(pricing.computeTotals(orders[0].items, 'SAVE10').total, 2194.5);
});

// Representative fixtures model the ticket's order shapes, not database records.
// GST rates are explicit percentages, with matching HSN codes.
function mixedItems(ricePrice, gheePrice) {
  return [
    { id: 1, name: 'Rice', sku: 'RICE', price: ricePrice, qty: 2, hsn: '1006', gstRate: 5 },
    { id: 2, name: 'Ghee', sku: 'GHEE', price: gheePrice, qty: 2, hsn: '0405', gstRate: 12 }
  ];
}

function mixedRows(ricePrice, gheePrice, riceTax, gheeTax) {
  return [
    { name: 'Rice', sku: 'RICE', hsn: '1006', qty: 2, price: ricePrice, gstPercent: 5, line: ricePrice * 2, lineTax: riceTax },
    { name: 'Ghee', sku: 'GHEE', hsn: '0405', qty: 2, price: gheePrice, gstPercent: 12, line: gheePrice * 2, lineTax: gheeTax }
  ];
}

function pricingFigures(totals) {
  return {
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxable: totals.taxable,
    tax: totals.tax,
    cgst: totals.cgst,
    sgst: totals.sgst,
    total: totals.total
  };
}

test('CURRENT BEHAVIOUR: #1001 mixed GST without coupon matches pricing', function () {
  var order = { id: 1001, items: mixedItems(200, 100), coupon: '' };
  var actual = invoice.computeInvoiceFigures(order);
  var billed = pricing.computeTotals(order.items, order.coupon);

  assert.deepStrictEqual(actual, {
    subtotal: 600, discount: 0, tax: 44, cgst: 22, sgst: 22, total: 644,
    rows: mixedRows(200, 100, 20, 24)
  });
  assert.deepStrictEqual(pricingFigures(billed), {
    subtotal: 600, discount: 0, taxable: 600, tax: 44, cgst: 22, sgst: 22, total: 644
  });
  assert.strictEqual(actual.total, billed.total);
  assert.strictEqual(actual.tax, billed.tax);
});

test('CURRENT BEHAVIOUR: #1002 SAVE10 applies discount before GST and matches pricing', function () {
  var order = { id: 1002, items: mixedItems(200, 100), coupon: 'SAVE10' };
  var actual = invoice.computeInvoiceFigures(order);
  var billed = pricing.computeTotals(order.items, order.coupon);

  assert.deepStrictEqual(actual, {
    subtotal: 600, discount: 60, tax: 39.6, cgst: 19.8, sgst: 19.8, total: 579.6,
    rows: mixedRows(200, 100, 18, 21.6)
  });
  assert.deepStrictEqual(pricingFigures(billed), {
    subtotal: 600, discount: 60, taxable: 540, tax: 39.6, cgst: 19.8, sgst: 19.8, total: 579.6
  });
  assert.strictEqual(actual.total, billed.total);
  assert.strictEqual(actual.tax, billed.tax);
});

test('CURRENT BEHAVIOUR: #1004 SAVE10 on 2240 respects the 150 cap', function () {
  var order = { id: 1004, items: mixedItems(560, 560), coupon: 'SAVE10' };
  var actual = invoice.computeInvoiceFigures(order);
  var billed = pricing.computeTotals(order.items, order.coupon);

  assert.deepStrictEqual(actual, {
    subtotal: 2240, discount: 150, tax: 177.65, cgst: 88.83, sgst: 88.82, total: 2267.65,
    rows: mixedRows(560, 560, 52.25, 125.4)
  });
  assert.deepStrictEqual(pricingFigures(billed), {
    subtotal: 2240, discount: 150, taxable: 2090, tax: 177.65, cgst: 88.83, sgst: 88.82, total: 2267.65
  });
  assert.strictEqual(actual.total, billed.total);
  assert.strictEqual(actual.tax, billed.tax);
});

test('CURRENT BEHAVIOUR: #1008 all 18 percent without coupon matches pricing', function () {
  var order = {
    id: 1008,
    coupon: '',
    items: [
      { id: 3, name: 'Tea', sku: 'TEA', price: 200, qty: 2, hsn: '0902', gstRate: 18 },
      { id: 4, name: 'Coffee', sku: 'COFFEE', price: 100, qty: 1, hsn: '0901', gstRate: 18 }
    ]
  };
  var actual = invoice.computeInvoiceFigures(order);
  var billed = pricing.computeTotals(order.items, order.coupon);

  assert.deepStrictEqual(actual, {
    subtotal: 500, discount: 0, tax: 90, cgst: 45, sgst: 45, total: 590,
    rows: [
      { name: 'Tea', sku: 'TEA', hsn: '0902', qty: 2, price: 200, gstPercent: 18, line: 400, lineTax: 72 },
      { name: 'Coffee', sku: 'COFFEE', hsn: '0901', qty: 1, price: 100, gstPercent: 18, line: 100, lineTax: 18 }
    ]
  });
  assert.deepStrictEqual(pricingFigures(billed), {
    subtotal: 500, discount: 0, taxable: 500, tax: 90, cgst: 45, sgst: 45, total: 590
  });
  assert.strictEqual(actual.total, billed.total);
  assert.strictEqual(actual.tax, billed.tax);
});
