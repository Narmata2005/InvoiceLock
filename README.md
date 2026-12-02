
Demo Link : https://drive.google.com/drive/folders/15iBRy1TPEjPksCz1zGQCbW43GVy4zsNJ?usp=sharing

# InvoiceLock

Stopping double-financing of MSME invoices with a shared, first-lien-wins registry on the NPCI Drunix blockchain (Hyperledger Fabric based).

## The problem

A small supplier (MSME) sells on credit and borrows against the invoice. Nothing stops it from pledging the same invoice to two lenders, because lenders cannot see each other's records. Only one of them can be repaid from the buyer's payment. This is double financing, and it is hardest to detect in bilateral deals.

## The solution

Each invoice is registered once on a ledger run by several organisations. Before lending, a lender places a **lien** on the invoice. A Go chaincode enforces one rule: **the first valid lien wins; any later lien on the same invoice is rejected by the network.** No single bank or server can override it.

## How it works

```
React dashboard (3000)
      |
Express API (5000)  -- ledger.js (Fabric Gateway SDK)
      |
Drunix network: Org1 (LenderA) + Org2 (LenderB), orderer, peers
      |
Go chaincode "invoicelock" -> ledger
```

A lien request is signed by the lender's organisation, endorsed by peers of both orgs (the chaincode runs in simulation), ordered into a block by the orderer, then validated and committed. A second lien is rejected during endorsement with `DOUBLE FINANCING BLOCKED`. If two liens arrive at the same moment, the ledger's version check accepts only the first one in the block.

## Repository layout

| Path | Contents |
|---|---|

| `chaincode/invoice-lock/` | Go smart contract (`main.go`), unit tests (`main_test.go`), `go.mod`, `go.sum` |
| `backend/` | Express API. `ledger.js` talks to the blockchain, `index.js` exposes the routes |
| `frontend/` | React dashboard with charts, stats and a fraud simulator |
| `docs/` | `demo.sh` (end-to-end demo), `concurrency.sh` (two lenders at once), screenshots |

## Chaincode functions

| Function | Behaviour |
|---|---|
| `RegisterInvoice(id, supplier, buyer, amount)` | Fails if the ID already exists |
| `PlaceLien(id)` | The lender is the **authenticated caller** (its organisation), not an argument. Fails with `DOUBLE FINANCING BLOCKED` if a lien exists |
| `GetInvoiceStatus(id)` | Returns the invoice |
| `SettleInvoice(id)` | Only a LIENED invoice, and only by the organisation holding the lien |

Lender identity comes from the signed transaction (`GetClientIdentity()`): Org1MSP is LenderA and Org2MSP is LenderB. Certificates are issued by each organisation's Fabric CA.

## API

| Route | Purpose |
|---|---|
| `POST /invoice/register` | Register an invoice |
| `GET /invoice/status/:irn` | Check status |
| `POST /lien/place` | Place a lien (`lenderId` is `LenderA` or `LenderB`) |
| `POST /invoice/settle` | Settle (only the lien holder succeeds) |
| `GET /invoices`, `GET /stats` | Invoices this server has seen, and counters |

The invoice, its status and the lien holder are stored **on the ledger**. Due date, lien amount and rate are kept **off-chain** in the Node server.

## Run it

**Prerequisites:** Ubuntu (WSL on Windows), Docker, Go, Node 20 (nvm), and a running Drunix test network with the chaincode deployed. Drunix itself is not included in this repository.

**1. Network.** From the Drunix `drunix-network/test-network` folder. The exact start-up flags we used were not recorded; our containers (Fabric CAs, YugabyteDB) match this form, so confirm it against `./network.sh -h`:

```bash
./network.sh up createChannel -ca
```

**2. Deploy the chaincode** (increase the version when you change the code):

```bash
./network.sh deployCC -c mychannel -ccn invoicelock \
  -ccp <path-to-repo>/chaincode/invoice-lock -ccl go -ccv 2.0
```

**3. Test the chaincode without the network:**

```bash
cd chaincode/invoice-lock && go test ./... -v
```

**4. Backend.** It reads certificates from `~/invoicelock/drunix/drunix-network/test-network` by default. Set `NET_DIR` to change this.

```bash
cd backend && npm install && node index.js
```

**5. Dashboard:**

```bash
cd frontend && npm install && npm start
```

Open `http://localhost:3000`.

## Demo

```bash
cd docs
./demo.sh INV1001        # use a new invoice ID every run
./concurrency.sh INV1002 # two lenders at the same moment
```

Expected for `demo.sh`:

1. LenderA (Org1) registers and places a lien: success, status `Encumbered`
2. LenderB (Org2) tries the same invoice: `DOUBLE FINANCING BLOCKED`
3. LenderB tries to settle LenderA's lien: `UNAUTHORISED`
4. Final state: still held by LenderA

Screenshots are in `docs/screenshots/`.

## Status

**Working**
- Two-organisation Drunix network with the chaincode deployed
- First-lien-wins enforced on-chain, with the chaincode's own error returned to the API
- Lender identity taken from the organisation's certificate, with settle restricted to the lien holder
- Express API reading and writing the ledger; React dashboard with live stats and a fraud simulator

## Limitations 

- Our demo backend holds both lenders' private keys. In production each lender would run its own client.
- The organisation-to-lender mapping is hard-coded in the chaincode.
- Anyone can register an invoice. There is no check that the invoice is genuine.
- Lien amount, rate and due date are off-chain. Private Data Collections are planned but not implemented.
- The chaincode has no list function, so the backend remembers invoice IDs in `meta.json`. `blockedAttempts` resets when the server restarts.
- The roles of Drunix's lite and committing peers are not exercised separately; the demo submits through one peer per org.
- Test-network credentials are used. This is a prototype, not production software.

## Roadmap

1. Private Data Collections for lien terms, so one lender cannot read another's
2. Invoice authenticity: tie registration to the e-invoice IRN or buyer confirmation
3. A `ListInvoices` query and key history for an audit trail
4. Lender registry on the ledger instead of a hard-coded mapping
5. One-command start script and `.env.example`

## Tech stack

Go, Hyperledger Fabric / NPCI Drunix, Fabric Gateway SDK, Node.js, Express, React, Docker.
