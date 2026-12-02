import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { PieChart, Pie, Cell, Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from 'recharts';
import './App.css';

function App() {
  const [irn, setIrn] = useState('');
  const [sellerId, setSellerId] = useState('');
  const [buyerId, setBuyerId] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [lenderId, setLenderId] = useState('LenderA');
  const [statusResult, setStatusResult] = useState(null);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('');
  const [simulatorLog, setSimulatorLog] = useState([]);
  const [isSimulating, setIsSimulating] = useState(false);
  const [stats, setStats] = useState(null);

  const API = 'http://localhost:5000';
  const COLORS = ['#1a73e8', '#f9ab00', '#34a853'];

  const showMessage = (msg, type = 'success') => {
    setMessage(msg);
    setMessageType(type);
  };

  const addLog = (text, type = 'info') => {
    setSimulatorLog((prev) => [...prev, { text, type, time: new Date().toLocaleTimeString() }]);
  };

  // Fetch stats
  const fetchStats = async () => {
    try {
      const res = await axios.get(`${API}/stats`);
      setStats(res.data);
    } catch (err) {
      console.log('Stats not available yet');
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  // Register Invoice
  const registerInvoice = async () => {
    try {
      const res = await axios.post(`${API}/invoice/register`, {
        irn,
        sellerId,
        buyerId,
        amount: Number(amount),
        dueDate
      });
      showMessage(res.data.message, 'success');
      setStatusResult(res.data.data);
      fetchStats();
    } catch (err) {
      showMessage(err.response?.data?.error || 'Error registering invoice', 'error');
    }
  };

  // Check Status
  const checkStatus = async () => {
    try {
      const res = await axios.get(`${API}/invoice/status/${irn}`);
      setStatusResult(res.data);
      showMessage('Status fetched successfully', 'success');
    } catch (err) {
      showMessage(err.response?.data?.error || 'Invoice not found', 'error');
      setStatusResult(null);
    }
  };

  // Place Lien
  const placeLien = async () => {
    try {
      const res = await axios.post(`${API}/lien/place`, {
        irn,
        lenderId,
        amount: Number(amount),
        rate: 11.5
      });
      showMessage(res.data.message, 'success');
      setStatusResult(res.data.data);
      fetchStats();
    } catch (err) {
      showMessage(err.response?.data?.error || 'Failed to place lien', 'error');
      fetchStats();
    }
  };

  // Settle Invoice
  const settleInvoice = async () => {
    try {
      const res = await axios.post(`${API}/invoice/settle`, { irn });
      showMessage(res.data.message, 'success');
      setStatusResult(res.data.data);
      fetchStats();
    } catch (err) {
      showMessage(err.response?.data?.error || 'Failed to settle', 'error');
    }
  };

  // Fraud Simulator
  const runFraudSimulator = async () => {
    setIsSimulating(true);
    setSimulatorLog([]);
    const testIRN = `SIM-${Date.now().toString().slice(-6)}`;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const addLogWithDelay = async (text, type = 'info') => {
      addLog(text, type);
      await wait(700);
    };

    try {
      await addLogWithDelay(`Starting Fraud Simulator with IRN: ${testIRN}`, 'info');
      await addLogWithDelay('Step 1: Registering invoice...', 'info');
      await axios.post(`${API}/invoice/register`, {
        irn: testIRN,
        sellerId: 'MSME-SIM',
        buyerId: 'BUYER-SIM',
        amount: 85000,
        dueDate: '2026-12-31'
      });
      await addLogWithDelay('Invoice registered → Status: Available', 'success');

      await addLogWithDelay('Step 2: Lender A placing lien...', 'info');
      await axios.post(`${API}/lien/place`, {
        irn: testIRN,
        lenderId: 'LenderA',
        amount: 80000,
        rate: 11.5
      });
      await addLogWithDelay('Lender A → Lien placed successfully', 'success');

      await addLogWithDelay('Step 3: Lender B attempting same IRN...', 'info');
      try {
        await axios.post(`${API}/lien/place`, {
          irn: testIRN,
          lenderId: 'LenderB',
          amount: 80000,
          rate: 12.0
        });
        await addLogWithDelay('ERROR: Lender B succeeded (should not happen)', 'error');
      } catch (err) {
        await addLogWithDelay(`Lender B → BLOCKED: ${err.response?.data?.error || 'Already Encumbered'}`, 'success');
      }

      await addLogWithDelay('Simulator finished. Double-financing prevented.', 'success');
      fetchStats();
    } catch (err) {
      await addLogWithDelay(`Simulator failed: ${err.message}`, 'error');
    }

    setIsSimulating(false);
  };

  // Chart Data
  const statusData = stats
    ? [
        { name: 'Available', value: stats.statusCount.Available || 0 },
        { name: 'Encumbered', value: stats.statusCount.Encumbered || 0 },
        { name: 'Settled', value: stats.statusCount.Settled || 0 }
      ]
    : [];

  const lienData = stats
    ? [
        { name: 'Successful Liens', value: stats.successfulLiens || 0 },
        { name: 'Blocked Attempts', value: stats.blockedAttempts || 0 }
      ]
    : [];

  return (
    <div className="container">
      <h1>InvoiceLock</h1>
      <p className="subtitle">Prevent Double Financing of MSME Invoices using Drunix</p>

      {/* Charts Section */}
      <div className="charts-row">
        <div className="card chart-card">
          <h3>Invoice Status</h3>
          {statusData.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={statusData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={70}
                  label
                >
                  {statusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="no-data">No data yet. Register some invoices.</p>
          )}
        </div>

        <div className="card chart-card">
          <h3>Lien Activity</h3>
          {lienData.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={lienData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#1a73e8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="no-data">No lien data yet.</p>
          )}
        </div>
      </div>

      {/* Main Actions */}
      <div className="card">
        <h2>Invoice Actions</h2>
        <div className="form-grid">
          <input type="text" placeholder="IRN (e.g. IRN001)" value={irn} onChange={(e) => setIrn(e.target.value)} />
          <input type="text" placeholder="Seller ID" value={sellerId} onChange={(e) => setSellerId(e.target.value)} />
          <input type="text" placeholder="Buyer ID" value={buyerId} onChange={(e) => setBuyerId(e.target.value)} />
          <input type="number" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          <select value={lenderId} onChange={(e) => setLenderId(e.target.value)}>
            <option value="LenderA">Lender A</option>
            <option value="LenderB">Lender B</option>
          </select>
        </div>

        <div className="buttons">
          <button onClick={registerInvoice}>1. Register Invoice</button>
          <button onClick={checkStatus}>2. Check Status</button>
          <button onClick={placeLien}>3. Place Lien</button>
          <button onClick={settleInvoice} className="secondary">4. Settle Invoice</button>
        </div>
      </div>

      {message && <div className={`message ${messageType}`}>{message}</div>}

      {statusResult && (
        <div className="result card">
          <h3>Current Status</h3>
          <div className="status-badge">
            Status: <strong>{statusResult.status || statusResult.data?.status}</strong>
          </div>
          <pre>{JSON.stringify(statusResult, null, 2)}</pre>
        </div>
      )}

      {/* Fraud Simulator */}
      <div className="card simulator">
        <h2>Fraud Simulator</h2>
        <p>Automatically tests double-financing protection. No need to fill the form.</p>
        <button onClick={runFraudSimulator} disabled={isSimulating}>
          {isSimulating ? 'Running Simulator...' : 'Run Fraud Simulator'}
        </button>

        {simulatorLog.length > 0 && (
          <div className="simulator-log">
            <h4>Simulation Log</h4>
            {simulatorLog.map((log, index) => (
              <div key={index} className={`log-item ${log.type}`}>
                <span className="time">[{log.time}]</span> {log.text}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;