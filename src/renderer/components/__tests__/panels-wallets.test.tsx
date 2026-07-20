import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('../../O2Web3Logo.jpg', () => ({ default: 'o2web3-logo.jpg' }));

import { WalletPanel, TrackingPanel, SmartWalletsPanel, ChainsPanel } from '../panels-wallets';

const mockWallet = {
  id: 'w1', name: 'Test Wallet', address: 'abc123def456',
  label: 'Test Wallet', chain: 'solana', hasKey: false,
};

function makeWallet(overrides: any = {}) {
  return { ...mockWallet, ...overrides };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('WalletPanel', () => {
  it('loads wallets on mount and shows empty state', async () => {
    (window.apex.db.getWallets as any).mockResolvedValue([]);
    render(<WalletPanel />);
    await waitFor(() => {
      expect(screen.getByText('No wallets added yet.')).toBeInTheDocument();
    });
    expect(window.apex.db.getWallets).toHaveBeenCalledTimes(1);
  });

  it('renders add wallet form elements', async () => {
    (window.apex.db.getWallets as any).mockResolvedValue([]);
    render(<WalletPanel />);
    expect(screen.getByPlaceholderText('Wallet address')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Label')).toBeInTheDocument();
    expect(screen.getByText('Add')).toBeInTheDocument();
    expect(screen.getByText('Import private key (encrypted)')).toBeInTheDocument();
  });

  it('shows private key inputs when checkbox is checked', async () => {
    (window.apex.db.getWallets as any).mockResolvedValue([]);
    render(<WalletPanel />);
    const checkbox = screen.getByText('Import private key (encrypted)').closest('label')!.querySelector('input')!;
    fireEvent.click(checkbox);
    expect(screen.getByPlaceholderText('Private key (hex/bs58)')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Encryption password (optional)')).toBeInTheDocument();
  });

  it('displays loaded wallets', async () => {
    const wallets = [makeWallet({ id: 'w1', label: 'Wallet 1', address: 'addr1' })];
    (window.apex.db.getWallets as any).mockResolvedValue(wallets);
    render(<WalletPanel />);
    await waitFor(() => {
      expect(screen.getByText('Wallet 1')).toBeInTheDocument();
    });
    expect(screen.getByText('addr1')).toBeInTheDocument();
  });

  it('calls addWallet when Add button is clicked', async () => {
    (window.apex.db.getWallets as any).mockResolvedValue([]);
    (window.apex.db.addWallet as any).mockResolvedValue({});
    render(<WalletPanel />);
    const addrInput = screen.getByPlaceholderText('Wallet address');
    const labelInput = screen.getByPlaceholderText('Label');
    fireEvent.change(addrInput, { target: { value: 'new-addr' } });
    fireEvent.change(labelInput, { target: { value: 'New Wallet' } });
    fireEvent.click(screen.getByText('Add'));
    await waitFor(() => {
      expect(window.apex.db.addWallet).toHaveBeenCalledWith({
        address: 'new-addr',
        label: 'New Wallet',
        chain: 'solana',
      });
    });
  });

  it('shows delete confirmation and handles deletion', async () => {
    const wallets = [makeWallet({ id: 'w1', name: 'W1', address: 'addr1', label: 'W1' })];
    (window.apex.db.getWallets as any).mockResolvedValue(wallets);
    render(<WalletPanel />);
    await waitFor(() => expect(screen.getByText('W1')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Delete'));
    expect(screen.getByText('Confirm')).toBeInTheDocument();
    expect(screen.getByText('Cancel')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Confirm'));
    await waitFor(() => {
      expect(window.apex.db.deleteWallet).toHaveBeenCalledWith('w1');
    });
  });

  it('shows wallet chain badge and export button for key wallets', async () => {
    const wallets = [makeWallet({ hasKey: true })];
    (window.apex.db.getWallets as any).mockResolvedValue(wallets);
    render(<WalletPanel />);
    await waitFor(() => {
      const badges = screen.getAllByText(/solana/);
      expect(badges.length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Export')).toBeInTheDocument();
    });
  });
});

describe('TrackingPanel', () => {
  it('loads tracked wallets on mount', async () => {
    (window.apex.tracking.getTracked as any).mockResolvedValue([]);
    const addToast = vi.fn();
    render(<TrackingPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('No wallets being tracked.')).toBeInTheDocument();
    });
  });

  it('adds a tracked wallet', async () => {
    (window.apex.tracking.getTracked as any).mockResolvedValue([]);
    (window.apex.tracking.addTracked as any).mockResolvedValue({ address: 'new-addr', label: 'New Track', chain: 'solana', winRate: 0.5, totalTrades: 10, pnl: 100 });
    const addToast = vi.fn();
    render(<TrackingPanel addToast={addToast} />);
    const addrInput = screen.getByPlaceholderText('Wallet address');
    fireEvent.change(addrInput, { target: { value: 'new-addr' } });
    fireEvent.click(screen.getByText('Track'));
    await waitFor(() => {
      expect(window.apex.tracking.addTracked).toHaveBeenCalledWith('new-addr', 'Tracked', 'solana');
    });
  });

  it('removes a tracked wallet', async () => {
    const tracked = [{ address: 'addr1', label: 'Trader A', chain: 'solana', winRate: 0.6, totalTrades: 20, pnl: 500 }];
    (window.apex.tracking.getTracked as any).mockResolvedValue(tracked);
    const addToast = vi.fn();
    render(<TrackingPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('Trader A')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Remove'));
    await waitFor(() => {
      expect(window.apex.tracking.removeTracked).toHaveBeenCalledWith('addr1');
    });
  });
});

describe('SmartWalletsPanel', () => {
  it('loads cached smart wallets on mount', async () => {
    (window.apex.smart.cached as any).mockResolvedValue([]);
    const addToast = vi.fn();
    render(<SmartWalletsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('No smart wallets found. Run a discovery scan.')).toBeInTheDocument();
    });
  });

  it('scans for smart wallets on button click', async () => {
    (window.apex.smart.cached as any).mockResolvedValue([]);
    (window.apex.smart.scan as any).mockResolvedValue([
      { address: 'sw1', label: 'Smart Trader', chain: 'solana', score: 90, winRate: 80, totalPnl: 5000, totalTrades: 100, tokensHeld: ['SOL'], riskLevel: 'low' },
    ]);
    const addToast = vi.fn();
    render(<SmartWalletsPanel addToast={addToast} />);
    const discoverBtn = screen.getByText('Discover Wallets');
    fireEvent.click(discoverBtn);
    await waitFor(() => {
      expect(window.apex.smart.scan).toHaveBeenCalled();
    });
  });
});


