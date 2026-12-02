#!/usr/bin/env bash
# End-to-end demo through the API. Each lender signs with its own organisation.
ID=${1:?usage: ./demo.sh INV1001}
API=http://localhost:5000
post() { curl -s -X POST $API/$1 -H "Content-Type: application/json" -d "$2"; }

echo "== 1. Supplier registers $ID";           post invoice/register "{\"irn\":\"$ID\",\"sellerId\":\"SupplierX\",\"buyerId\":\"BuyerY\",\"amount\":100000}" | jq -c '{message,error}'
echo "== 2. LenderA (Org1) places a lien";     post lien/place "{\"irn\":\"$ID\",\"lenderId\":\"LenderA\",\"amount\":80000,\"rate\":12}" | jq -c '{message,error}'
echo "== 3. LenderB (Org2) tries the same one"; post lien/place "{\"irn\":\"$ID\",\"lenderId\":\"LenderB\",\"amount\":75000,\"rate\":11}" | jq -c '{error,blocked}'
echo "== 4. LenderB tries to settle LenderA's lien"; post invoice/settle "{\"irn\":\"$ID\",\"lenderId\":\"LenderB\"}" | jq -c '{error}'
echo "== 5. Final state";                       curl -s $API/invoice/status/$ID | jq -c .
