package main

import (
	"strings"
	"testing"

	"github.com/hyperledger/fabric-chaincode-go/pkg/cid"
	"github.com/hyperledger/fabric-chaincode-go/shim"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

type fakeStub struct {
	shim.ChaincodeStubInterface
	state map[string][]byte
}

func (s *fakeStub) GetState(k string) ([]byte, error) { return s.state[k], nil }
func (s *fakeStub) PutState(k string, v []byte) error  { s.state[k] = v; return nil }

type fakeID struct {
	cid.ClientIdentity
	msp, id string
}

func (f *fakeID) GetMSPID() (string, error) { return f.msp, nil }
func (f *fakeID) GetID() (string, error)    { return f.id, nil }

type fakeCtx struct {
	contractapi.TransactionContextInterface
	stub *fakeStub
	id   *fakeID
}

func (c *fakeCtx) GetStub() shim.ChaincodeStubInterface { return c.stub }
func (c *fakeCtx) GetClientIdentity() cid.ClientIdentity { return c.id }

func newCtx() *fakeCtx {
	return &fakeCtx{stub: &fakeStub{state: map[string][]byte{}}, id: &fakeID{msp: "Org1MSP", id: "cert-A"}}
}
func (c *fakeCtx) as(msp, id string) *fakeCtx { c.id = &fakeID{msp: msp, id: id}; return c }

func mustFail(t *testing.T, err error, want string) {
	t.Helper()
	if err == nil || !strings.Contains(err.Error(), want) {
		t.Fatalf("expected error containing %q, got %v", want, err)
	}
}

func setup(t *testing.T) (*InvoiceContract, *fakeCtx) {
	c, ctx := &InvoiceContract{}, newCtx()
	if err := c.RegisterInvoice(ctx, "INV1", "S", "B", 1000); err != nil {
		t.Fatal(err)
	}
	return c, ctx
}

func TestDuplicateRegistrationRejected(t *testing.T) {
	c, ctx := setup(t)
	mustFail(t, c.RegisterInvoice(ctx, "INV1", "S", "B", 1000), "already registered")
}

func TestFirstLienWinsSecondBlocked(t *testing.T) {
	c, ctx := setup(t)
	if err := c.PlaceLien(ctx.as("Org1MSP", "cert-A"), "INV1"); err != nil {
		t.Fatal(err)
	}
	mustFail(t, c.PlaceLien(ctx.as("Org2MSP", "cert-B"), "INV1"), "DOUBLE FINANCING BLOCKED")
	inv, _ := c.GetInvoiceStatus(ctx, "INV1")
	if inv.LienHolder != "LenderA" || inv.LienMSP != "Org1MSP" || inv.Status != "LIENED" {
		t.Fatalf("unexpected state %+v", inv)
	}
}

func TestLienUsesCallerIdentityNotArgument(t *testing.T) {
	c, ctx := setup(t)
	if err := c.PlaceLien(ctx.as("Org2MSP", "cert-B"), "INV1"); err != nil {
		t.Fatal(err)
	}
	inv, _ := c.GetInvoiceStatus(ctx, "INV1")
	if inv.LienHolder != "LenderB" || inv.LienHolderID != "cert-B" {
		t.Fatalf("lien holder not taken from caller: %+v", inv)
	}
}

func TestUnknownOrgCannotLien(t *testing.T) {
	c, ctx := setup(t)
	mustFail(t, c.PlaceLien(ctx.as("Org9MSP", "x"), "INV1"), "not an authorised lender")
}

func TestOnlyLienHolderCanSettle(t *testing.T) {
	c, ctx := setup(t)
	_ = c.PlaceLien(ctx.as("Org1MSP", "cert-A"), "INV1")
	mustFail(t, c.SettleInvoice(ctx.as("Org2MSP", "cert-B"), "INV1"), "UNAUTHORISED")
	if err := c.SettleInvoice(ctx.as("Org1MSP", "cert-A"), "INV1"); err != nil {
		t.Fatal(err)
	}
}

func TestCannotSettleUnliened(t *testing.T) {
	c, ctx := setup(t)
	mustFail(t, c.SettleInvoice(ctx, "INV1"), "only a LIENED invoice")
}

func TestLienOnMissingInvoice(t *testing.T) {
	c, ctx := &InvoiceContract{}, newCtx()
	mustFail(t, c.PlaceLien(ctx, "NOPE"), "not found")
}
