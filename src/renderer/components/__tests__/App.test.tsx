import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('../../O2Web3Logo.jpg', () => ({ default: 'o2web3-logo.jpg' }));
vi.mock('../panels-trading', () => ({
  Dashboard: () => <div data-testid="dashboard">Dashboard</div>,
  PositionsPanel: () => <div>PositionsPanel</div>,
  HistoryPanel: () => <div>HistoryPanel</div>,
  ScannerPanel: () => <div>ScannerPanel</div>,
  CopyTradingPanel: () => <div>CopyTradingPanel</div>,
  DeployPanel: () => <div>DeployPanel</div>,
  BacktestPanel: () => <div>BacktestPanel</div>,
}));
vi.mock('../panels-wallets', () => ({
  WalletPanel: () => <div>WalletPanel</div>,
  TrackingPanel: () => <div>TrackingPanel</div>,
  SmartWalletsPanel: () => <div>SmartWalletsPanel</div>,
  ChainsPanel: () => <div>ChainsPanel</div>,
}));
vi.mock('../panels-tools', () => ({
  AnalyticsPanel: () => <div>AnalyticsPanel</div>,
  PumpPanel: () => <div>PumpPanel</div>,
  AlertsPanel: () => <div>AlertsPanel</div>,
  MevPanel: () => <div>MevPanel</div>,
}));
vi.mock('../panels-system', () => ({
  PerfPanel: () => <div>PerfPanel</div>,
  SettingsPanel: () => <div>SettingsPanel</div>,
}));

import App from '../../App';

beforeEach(() => {
  vi.clearAllMocks();
});

function unlock(password = 'test123') {
  const input = screen.getByPlaceholderText('Master password');
  fireEvent.change(input, { target: { value: password } });
  fireEvent.click(screen.getByText('Unlock'));
}

describe('App', () => {
  it('shows login screen when password is set', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
  });

  it('shows first-run screen when no password set', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: false });
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Create master password')).toBeInTheDocument();
    });
  });

  it('shows error on wrong password', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    (window.apex.db.init as any).mockResolvedValue({ success: false });
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
    unlock('wrong');
    await waitFor(() => {
      expect(screen.getByText('Wrong password')).toBeInTheDocument();
    });
  });

  it('renders dashboard after successful unlock', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    (window.apex.db.init as any).mockResolvedValue({ success: true });
    (window.apex.app.getVersion as any).mockResolvedValue('0.1.0');
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    (window.apex.paper.getState as any).mockResolvedValue({ mode: 'paper', balance: 10000 });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
    unlock();
    await waitFor(() => {
      expect(screen.getByTestId('dashboard')).toBeInTheDocument();
    });
  });

  it('displays version after unlock', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    (window.apex.db.init as any).mockResolvedValue({ success: true });
    (window.apex.app.getVersion as any).mockResolvedValue('1.2.3');
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    (window.apex.paper.getState as any).mockResolvedValue({ mode: 'paper', balance: 10000 });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
    unlock();
    await waitFor(() => {
      expect(screen.getByText('v1.2.3')).toBeInTheDocument();
    });
  });

  it('calls db.init when unlocking', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    (window.apex.db.init as any).mockResolvedValue({ success: true });
    (window.apex.app.getVersion as any).mockResolvedValue('0.1.0');
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    (window.apex.paper.getState as any).mockResolvedValue({ mode: 'paper', balance: 10000 });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
    unlock('my-password');
    await waitFor(() => {
      expect(window.apex.db.init).toHaveBeenCalledWith('my-password');
    });
  });

  it('sets up toast listener after unlock', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    (window.apex.db.init as any).mockResolvedValue({ success: true });
    (window.apex.app.getVersion as any).mockResolvedValue('0.1.0');
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    (window.apex.paper.getState as any).mockResolvedValue({ mode: 'paper', balance: 10000 });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
    unlock();
    await waitFor(() => {
      expect(window.apex.notification.onToast).toHaveBeenCalled();
    });
  });

  it('sets up trade triggered listener after unlock', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    (window.apex.db.init as any).mockResolvedValue({ success: true });
    (window.apex.app.getVersion as any).mockResolvedValue('0.1.0');
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    (window.apex.paper.getState as any).mockResolvedValue({ mode: 'paper', balance: 10000 });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
    unlock();
    await waitFor(() => {
      expect(window.apex.positions.onTriggered).toHaveBeenCalled();
    });
  });

  it('shows paper mode badge after unlock', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    (window.apex.db.init as any).mockResolvedValue({ success: true });
    (window.apex.app.getVersion as any).mockResolvedValue('0.1.0');
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    (window.apex.paper.getState as any).mockResolvedValue({ mode: 'paper', balance: 5000 });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
    unlock();
    await waitFor(() => {
      expect(screen.getByText('Paper')).toBeInTheDocument();
      expect(screen.getByText('$5000.00')).toBeInTheDocument();
    });
  });

  it('does not show panic sell button with no positions', async () => {
    (window.apex.db.checkAuth as any).mockResolvedValue({ passwordSet: true });
    (window.apex.db.init as any).mockResolvedValue({ success: true });
    (window.apex.app.getVersion as any).mockResolvedValue('0.1.0');
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    (window.apex.paper.getState as any).mockResolvedValue({ mode: 'paper', balance: 10000 });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Enter master password')).toBeInTheDocument();
    });
    unlock();
    await waitFor(() => {
      expect(screen.queryByText(/Panic Sell/)).not.toBeInTheDocument();
    });
  });
});
