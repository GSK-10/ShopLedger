var test = require('node:test');
var assert = require('node:assert/strict');
var orders = require('../lib/orders');
var dates = require('../lib/dates');
var ledger = require('../lib/ledger');

test('orders use chronological dates and settlements accept only positive numeric amounts', function () {
  var db = ledgerDb();
  var payment = ledger.recordSettlement(db, 1, '500');
  var invalidAmounts = [0, -500, NaN, Infinity, -Infinity, 'abc', '', ' ', null, undefined, true, [], [500], {}];
  var invalidResults = invalidAmounts.map(function (amount) {
    var invalidDb = ledgerDb();
    var result = ledger.recordSettlement(invalidDb, 1, amount);
    return { ok: result.ok, unchanged: JSON.stringify(invalidDb) === JSON.stringify(ledgerDb()) };
  });

  assert.deepStrictEqual({
    sorted: orderIds(orders.list(orderDb())),
    from: orderIds(orders.list(orderDb(), { from: '2022-01-30' })),
    to: orderIds(orders.list(orderDb(), { to: '2022-03-15' })),
    range: orderIds(orders.list(orderDb(), { from: '2022-01-01', to: '2022-03-31' })),
    paymentOk: payment.ok,
    totalSettled: db.customers[0].totalSettled,
    balance: db.customers[0].balance,
    amount: payment.settlement.amount,
    invalid: invalidResults
  }, {
    sorted: [1, 2, 3], from: [1, 2], to: [1, 2, 3], range: [1, 2],
    paymentOk: true, totalSettled: 1700, balance: 732.01, amount: 500,
    invalid: invalidAmounts.map(function () { return { ok: false, unchanged: true }; })
  });
});

function orderDb() {
  return {
    orders: [
      { id: 1, date: '15/03/2022' },
      { id: 2, date: '30/01/2022' },
      { id: 3, date: '28/12/2021' }
    ]
  };
}

function orderIds(list) {
  return list.map(function (order) { return order.id; });
}

test('CURRENT BEHAVIOUR: default order sorts newest real date first', function () {
  var db = orderDb();
  assert.deepStrictEqual(orderIds(orders.list(db)), [1, 2, 3]);
  assert.deepStrictEqual(db, orderDb());
});

test('CURRENT BEHAVIOUR: ISO from filter includes March and January 30', function () {
  assert.deepStrictEqual(orderIds(orders.list(orderDb(), { from: '2022-01-30' })), [1, 2]);
});

test('CURRENT BEHAVIOUR: ISO to filter includes earlier dates and March 15', function () {
  assert.deepStrictEqual(orderIds(orders.list(orderDb(), { to: '2022-03-15' })), [1, 2, 3]);
});

test('CURRENT BEHAVIOUR: ISO January through March range excludes December 2021', function () {
  assert.deepStrictEqual(orderIds(orders.list(orderDb(), {
    from: '2022-01-01', to: '2022-03-31'
  })), [1, 2]);
});

test('CURRENT BEHAVIOUR: normalizeDateKey returns display dates without validation or padding', function () {
  [
    ['2022-03-15', '15/03/2022'],
    ['30/01/2022', '30/01/2022'],
    [' 28/12/2021 ', '28/12/2021'],
    [' 2022-01-30 ', '30/01/2022'],
    ['2022-3-5', '5/3/2022'],
    ['2022-99-40', '40/99/2022'],
    ['not-a-date', 'date/a/not'],
    ['', ''],
    [null, ''],
    [undefined, '']
  ].forEach(function (example) {
    assert.strictEqual(dates.normalizeDateKey(example[0]), example[1]);
  });
});

function ledgerDb() {
  return {
    customers: [{
      id: 1, name: 'Test customer', openingBalance: 0,
      totalBilled: 2432.01, totalSettled: 1200, balance: 1232.01
    }],
    settlements: [{ id: 500, note: 'Existing entry' }],
    nextSettlementId: 501
  };
}

function assertRecorded(db, result, amount, totalSettled, balance) {
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.customer, db.customers[0]);
  assert.deepStrictEqual(result.customer, {
    id: 1, name: 'Test customer', openingBalance: 0,
    totalBilled: 2432.01, totalSettled: totalSettled, balance: balance
  });
  assert.strictEqual(result.settlement, db.settlements[0]);
  assert.deepStrictEqual(result.settlement, {
    id: 501, customerId: 1, customerName: 'Test customer',
    date: '15/03/2022', amount: amount, mode: 'upi', note: 'Khata settlement'
  });
  assert.deepStrictEqual(db.settlements[1], { id: 500, note: 'Existing entry' });
  assert.strictEqual(db.settlements.length, 2);
  assert.strictEqual(db.nextSettlementId, 502);
}

test('CURRENT BEHAVIOUR: numeric 500 settlement leaves balance 732.01', function (t) {
  t.mock.method(dates, 'today', function () { return '15/03/2022'; });
  var db = ledgerDb();
  var result = ledger.recordSettlement(db, 1, 500);
  assertRecorded(db, result, 500, 1700, 732.01);
});

test('CURRENT BEHAVIOUR: string 500 settlement leaves numeric balance 732.01', function (t) {
  t.mock.method(dates, 'today', function () { return '15/03/2022'; });
  var db = ledgerDb();
  var result = ledger.recordSettlement(db, 1, '500');
  assertRecorded(db, result, 500, 1700, 732.01);
});

[
  { name: 'zero', amount: 0 },
  { name: 'negative', amount: -500 },
  { name: 'NaN', amount: NaN }
].forEach(function (example) {
  test('CURRENT BEHAVIOUR: ' + example.name + ' settlement is rejected without mutation', function () {
    var db = ledgerDb();
    assert.deepStrictEqual(ledger.recordSettlement(db, 1, example.amount), {
      ok: false, error: 'Settlement amount must be greater than zero'
    });
    assert.deepStrictEqual(db, ledgerDb());
  });
});

test('CURRENT BEHAVIOUR: non-numeric text is rejected without mutation', function () {
  var db = ledgerDb();
  var result = ledger.recordSettlement(db, 1, 'abc');
  assert.deepStrictEqual(result, {
    ok: false, error: 'Settlement amount must be greater than zero'
  });
  assert.deepStrictEqual(db, ledgerDb());
});
