const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const ledger = require('./ledger');

const app = express();
const PORT = 5000;
app.use(cors());
app.use(bodyParser.json());

// Off-chain extras the chaincode does not store (later: Private Data Collections)
const fs = require('fs');
const META_FILE = __dirname + '/meta.json';
let meta = {};
try { meta = JSON.parse(fs.readFileSync(META_FILE, 'utf8')); } catch (_) {}
const saveMeta = () => { try { fs.writeFileSync(META_FILE, JSON.stringify(meta)); } catch (_) {} };            // irn -> { dueDate, createdAt, lien: {amount, rate, placedAt} }
let blockedAttempts = 0;

const STATUS = { REGISTERED: 'Available', LIENED: 'Encumbered', SETTLED: 'Settled' };

const view = (irn, inv) => ({
  irn,
  sellerId: inv.supplier,
  buyerId: inv.buyer,
  amount: inv.amount,
  dueDate: meta[irn]?.dueDate,
  createdAt: meta[irn]?.createdAt,
  status: STATUS[inv.status] || inv.status,
  lien: inv.lienHolder ? { lenderId: inv.lienHolder, ...(meta[irn]?.lien || {}) } : null,
});

const notFound = (msg) => /not found/i.test(msg);

// ====================== REGISTER INVOICE ======================
app.post('/invoice/register', async (req, res) => {
  const { irn, sellerId, buyerId, amount, dueDate } = req.body;
  if (!irn || !sellerId || !buyerId || !amount) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  try {
    await ledger.registerInvoice(irn, sellerId, buyerId, amount);
    meta[irn] = { dueDate, createdAt: new Date() }; saveMeta();
    res.status(201).json({
      message: 'Invoice registered successfully (on ledger)',
      data: view(irn, await ledger.getInvoice(irn)),
    });
  } catch (e) {
    res.status(400).json({ error: ledger.reason(e) });
  }
});

// ====================== CHECK STATUS ======================
app.get('/invoice/status/:irn', async (req, res) => {
  try {
    const inv = await ledger.getInvoice(req.params.irn);
    res.json({ irn: inv.invoiceId, status: STATUS[inv.status] || inv.status, hasLien: !!inv.lienHolder });
  } catch (e) {
    const msg = ledger.reason(e);
    res.status(notFound(msg) ? 404 : 500).json({ error: notFound(msg) ? 'Invoice not found' : msg });
  }
});

// ====================== PLACE LIEN ======================
app.post('/lien/place', async (req, res) => {
  const { irn, lenderId, amount, rate } = req.body;
  if (!irn || !lenderId) return res.status(400).json({ error: 'Missing irn or lenderId' });
  try {
    await ledger.placeLien(irn, lenderId);
    meta[irn] = { ...(meta[irn] || {}), lien: { amount, rate, placedAt: new Date() } }; saveMeta();
    res.json({ message: 'Lien placed successfully (on ledger)', data: view(irn, await ledger.getInvoice(irn)) });
  } catch (e) {
    const msg = ledger.reason(e);
    if (notFound(msg)) return res.status(404).json({ error: 'Invoice not found' });
    if (/BLOCKED|already settled|MVCC|conflict/i.test(msg)) blockedAttempts++;
    res.status(400).json({ error: msg, blocked: /BLOCKED|MVCC|conflict/i.test(msg) });
  }
});

// ====================== SETTLE ======================
app.post('/invoice/settle', async (req, res) => {
  const { irn } = req.body;
  try {
    await ledger.settle(irn, req.body.lenderId || 'LenderA');
    res.json({ message: 'Invoice settled successfully', data: view(irn, await ledger.getInvoice(irn)) });
  } catch (e) {
    const msg = ledger.reason(e);
    res.status(notFound(msg) ? 404 : 500).json({ error: notFound(msg) ? 'Invoice not found' : msg });
  }
});

// ====================== LIST (invoices seen by this server) ======================
async function loadAll() {
  const out = {};
  for (const irn of Object.keys(meta)) {
    try { out[irn] = view(irn, await ledger.getInvoice(irn)); } catch (_) {}
  }
  return out;
}

app.get('/invoices', async (req, res) => res.json(await loadAll()));

// ====================== STATS ======================
app.get('/stats', async (req, res) => {
  const all = Object.values(await loadAll());
  const statusCount = { Available: 0, Encumbered: 0, Settled: 0 };
  all.forEach((i) => { if (statusCount[i.status] !== undefined) statusCount[i.status]++; });
  res.json({
    totalInvoices: all.length,
    statusCount,
    successfulLiens: statusCount.Encumbered + statusCount.Settled,
    blockedAttempts,
  });
});

ledger.init()
  .then(() => app.listen(PORT, () => console.log(`InvoiceLock backend (Drunix ledger) at http://localhost:${PORT}`)))
  .catch((e) => { console.error('Could not connect to the ledger:', e); process.exit(1); });
