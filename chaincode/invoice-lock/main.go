package main

import (
	"encoding/json"
	"fmt"

	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

type Invoice struct {
	InvoiceID    string `json:"invoiceId"`
	Supplier     string `json:"supplier"`
	Buyer        string `json:"buyer"`
	Amount       int    `json:"amount"`
	Status       string `json:"status"` // REGISTERED, LIENED, SETTLED
	LienHolder   string `json:"lienHolder"`
	LienMSP      string `json:"lienMsp"`
	LienHolderID string `json:"lienHolderId"`
	RegisteredBy string `json:"registeredBy"`
}

// Each lender is one organisation on the network.
var lenderNames = map[string]string{"Org1MSP": "LenderA", "Org2MSP": "LenderB"}

type InvoiceContract struct{ contractapi.Contract }

func (c *InvoiceContract) load(ctx contractapi.TransactionContextInterface, id string) (*Invoice, error) {
	b, err := ctx.GetStub().GetState(id)
	if err != nil {
		return nil, err
	}
	if b == nil {
		return nil, fmt.Errorf("invoice %s not found", id)
	}
	var inv Invoice
	if err := json.Unmarshal(b, &inv); err != nil {
		return nil, err
	}
	return &inv, nil
}

func (c *InvoiceContract) save(ctx contractapi.TransactionContextInterface, inv *Invoice) error {
	b, err := json.Marshal(inv)
	if err != nil {
		return err
	}
	return ctx.GetStub().PutState(inv.InvoiceID, b)
}

func (c *InvoiceContract) RegisterInvoice(ctx contractapi.TransactionContextInterface, id, supplier, buyer string, amount int) error {
	existing, err := ctx.GetStub().GetState(id)
	if err != nil {
		return err
	}
	if existing != nil {
		return fmt.Errorf("invoice %s already registered", id)
	}
	msp, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return err
	}
	return c.save(ctx, &Invoice{InvoiceID: id, Supplier: supplier, Buyer: buyer, Amount: amount, Status: "REGISTERED", RegisteredBy: msp})
}

// The lender is the authenticated caller, never an argument.
func (c *InvoiceContract) PlaceLien(ctx contractapi.TransactionContextInterface, id string) error {
	msp, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return err
	}
	name, ok := lenderNames[msp]
	if !ok {
		return fmt.Errorf("organisation %s is not an authorised lender", msp)
	}
	clientID, err := ctx.GetClientIdentity().GetID()
	if err != nil {
		return err
	}
	inv, err := c.load(ctx, id)
	if err != nil {
		return err
	}
	if inv.Status == "SETTLED" {
		return fmt.Errorf("invoice %s is already settled", id)
	}
	if inv.LienHolder != "" {
		return fmt.Errorf("DOUBLE FINANCING BLOCKED: invoice %s already has a lien by %s", id, inv.LienHolder)
	}
	inv.LienHolder, inv.LienMSP, inv.LienHolderID, inv.Status = name, msp, clientID, "LIENED"
	return c.save(ctx, inv)
}

func (c *InvoiceContract) GetInvoiceStatus(ctx contractapi.TransactionContextInterface, id string) (*Invoice, error) {
	return c.load(ctx, id)
}

// Only the organisation holding the lien may settle it.
func (c *InvoiceContract) SettleInvoice(ctx contractapi.TransactionContextInterface, id string) error {
	msp, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return err
	}
	inv, err := c.load(ctx, id)
	if err != nil {
		return err
	}
	if inv.Status != "LIENED" {
		return fmt.Errorf("invoice %s is %s, only a LIENED invoice can be settled", id, inv.Status)
	}
	if inv.LienMSP != msp {
		return fmt.Errorf("UNAUTHORISED: only the lien holder (%s) may settle invoice %s", inv.LienHolder, id)
	}
	inv.Status = "SETTLED"
	return c.save(ctx, inv)
}

func main() {
	cc, err := contractapi.NewChaincode(&InvoiceContract{})
	if err != nil {
		panic(err)
	}
	if err := cc.Start(); err != nil {
		panic(err)
	}
}
