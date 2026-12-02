const grpc = require('@grpc/grpc-js');
const { connect, signers } = require('@hyperledger/fabric-gateway');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const NET = process.env.NET_DIR ||
  path.join(process.env.HOME, 'invoicelock/drunix/drunix-network/test-network');
const first = (dir) => path.join(dir, fs.readdirSync(dir)[0]);

// Each lender is an organisation with its own certificate identity.
const LENDERS = {
  LenderA: { msp: 'Org1MSP', domain: 'org1.example.com', addr: 'localhost:7051', host: 'peer0.org1.example.com' },
  LenderB: { msp: 'Org2MSP', domain: 'org2.example.com', addr: 'localhost:9051', host: 'peer0.org2.example.com' },
};
const contracts = {};

function open(l) {
  const org = path.join(NET, 'organizations/peerOrganizations', l.domain);
  const user = path.join(org, 'users/User1@' + l.domain + '/msp');
  const tls = fs.readFileSync(path.join(org, 'tlsca/tlsca.' + l.domain + '-cert.pem'));
  const client = new grpc.Client(l.addr, grpc.credentials.createSsl(tls),
    { 'grpc.ssl_target_name_override': l.host });
  const gw = connect({
    client,
    identity: { mspId: l.msp, credentials: fs.readFileSync(first(path.join(user, 'signcerts'))) },
    signer: signers.newPrivateKeySigner(
      crypto.createPrivateKey(fs.readFileSync(first(path.join(user, 'keystore'))))),
    evaluateOptions: () => ({ deadline: Date.now() + 10000 }),
    endorseOptions: () => ({ deadline: Date.now() + 30000 }),
    submitOptions: () => ({ deadline: Date.now() + 30000 }),
    commitStatusOptions: () => ({ deadline: Date.now() + 60000 }),
  });
  return gw.getNetwork('mychannel').getContract('invoicelock');
}

async function init() {
  for (const [name, l] of Object.entries(LENDERS)) contracts[name] = open(l);
}

const as = (lender) => {
  if (!contracts[lender]) throw new Error('Unknown lender ' + lender);
  return contracts[lender];
};
const dec = (b) => JSON.parse(Buffer.from(b).toString());

// Registration and reads use LenderA's connection (placeholder for a platform org).
const registerInvoice = (id, seller, buyer, amount) =>
  as('LenderA').submitTransaction('RegisterInvoice', id, seller, buyer, String(Math.round(Number(amount))));
const getInvoice = async (id) => dec(await as('LenderA').evaluateTransaction('GetInvoiceStatus', id));

// Lien and settle are signed by the lender's own organisation.
const placeLien = (id, lender) => as(lender).submitTransaction('PlaceLien', id);
const settle = (id, lender) => as(lender).submitTransaction('SettleInvoice', id);

const reason = (err) => (err.details && err.details[0] && err.details[0].message) || err.message;
const isLender = (l) => !!LENDERS[l];

module.exports = { init, registerInvoice, placeLien, settle, getInvoice, reason, isLender };
