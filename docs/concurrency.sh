#!/usr/bin/env bash
# Two lenders try to lien the same invoice at the same moment.
ID=${1:?usage: ./concurrency.sh INV901}
API=http://localhost:5000
post() { curl -s -X POST $API/$1 -H "Content-Type: application/json" -d "$2"; }

echo "== Register $ID"
post invoice/register "{\"irn\":\"$ID\",\"sellerId\":\"SupplierX\",\"buyerId\":\"BuyerY\",\"amount\":100000}" | jq -c '{message,error}'

echo "== LenderA and LenderB submit at the same time"
post lien/place "{\"irn\":\"$ID\",\"lenderId\":\"LenderA\",\"amount\":80000,\"rate\":12}" > /tmp/a.json &
post lien/place "{\"irn\":\"$ID\",\"lenderId\":\"LenderB\",\"amount\":75000,\"rate\":11}" > /tmp/b.json &
wait
echo "LenderA: $(jq -c '{message,error,blocked}' /tmp/a.json)"
echo "LenderB: $(jq -c '{message,error,blocked}' /tmp/b.json)"

echo "== Ledger result"
curl -s $API/invoice/status/$ID | jq -c .
