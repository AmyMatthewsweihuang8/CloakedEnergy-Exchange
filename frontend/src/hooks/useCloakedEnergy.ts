import { useState, useCallback } from 'react';
import { useAccount, useWalletClient } from 'wagmi';
import { Contract, BrowserProvider } from 'ethers';
import { CLOAKED_ENERGY_EXCHANGE_ABI, CONTRACT_ADDRESS } from '@/lib/contractABI';
import { encryptUint64, initializeFHE } from '@/lib/fhe';
import { toast } from 'sonner';
import {
  toastTxPending,
  toastTxSuccess,
  toastTxError,
  toastUserRejected,
  toastEncrypting,
  dismissEncrypting
} from '@/lib/toast-utils';

export const useCloakedEnergy = () => {
  const { address } = useAccount();
  const { data: walletClient } = useWalletClient();
  const [isLoading, setIsLoading] = useState(false);

  const getContract = useCallback(async () => {
    if (!walletClient) throw new Error('Wallet not connected');
    const provider = new BrowserProvider(walletClient as any);
    const signer = await provider.getSigner();
    return new Contract(CONTRACT_ADDRESS, CLOAKED_ENERGY_EXCHANGE_ABI, signer);
  }, [walletClient]);

  const submitOffer = useCallback(async (listingId: number, offerAmount: number) => {
    if (!address) {
      toast.error('Connect wallet first');
      return;
    }

    setIsLoading(true);
    let txHash: `0x${string}` | undefined;

    try {
      const contract = await getContract();
      const listingInfo = await contract.getListingInfo(listingId);
      const supplier = listingInfo[0];

      if (supplier.toLowerCase() === address.toLowerCase()) {
        toast.error('Suppliers cannot offer on their own listings');
        throw new Error('Suppliers cannot offer on their own listings');
      }

      toastEncrypting();
      await initializeFHE();
      const encrypted = await encryptUint64(offerAmount, address);
      dismissEncrypting();

      const tx = await contract.submitOffer(listingId, encrypted.handle, encrypted.proof);
      txHash = tx.hash as `0x${string}`;
      toastTxPending(txHash, 'Submitting encrypted offer...');

      const receipt = await tx.wait();

      if (receipt.status === 1) {
        toastTxSuccess(txHash, 'Offer submitted successfully');
      } else {
        toastTxError(txHash, 'Transaction reverted');
      }

      return tx;
    } catch (error: any) {
      dismissEncrypting();

      if (error.code === 4001 || error.code === 'ACTION_REJECTED') {
        toastUserRejected();
      } else {
        toastTxError(txHash, error);
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [address, getContract]);

  const createListing = useCallback(async (
    energyType: string,
    details: string,
    metadataHash: string,
    durationInDays: number,
    minPrice: number
  ) => {
    if (!address) {
      toast.error('Connect wallet first');
      return;
    }

    setIsLoading(true);
    let txHash: `0x${string}` | undefined;

    try {
      const contract = await getContract();
      const durationSeconds = durationInDays * 24 * 60 * 60;

      const tx = await contract.createListingPlaintext(
        energyType,
        details,
        metadataHash,
        durationSeconds,
        minPrice
      );
      txHash = tx.hash as `0x${string}`;
      toastTxPending(txHash, 'Creating listing...');

      const receipt = await tx.wait();

      if (receipt.status === 1) {
        toastTxSuccess(txHash, 'Listing created successfully');
      } else {
        toastTxError(txHash, 'Transaction reverted');
      }

      return tx;
    } catch (error: any) {
      if (error.code === 4001 || error.code === 'ACTION_REJECTED') {
        toastUserRejected();
      } else {
        toastTxError(txHash, error);
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [address, getContract]);

  const finalizeListing = useCallback(async (listingId: number) => {
    if (!address) {
      toast.error('Connect wallet first');
      return;
    }

    setIsLoading(true);
    let txHash: `0x${string}` | undefined;

    try {
      const contract = await getContract();
      const tx = await contract.finalizeListing(listingId);
      txHash = tx.hash as `0x${string}`;
      toastTxPending(txHash, 'Finalizing listing...');

      const receipt = await tx.wait();

      if (receipt.status === 1) {
        toastTxSuccess(txHash, 'Listing finalized successfully');
      } else {
        toastTxError(txHash, 'Transaction reverted');
      }

      return tx;
    } catch (error: any) {
      if (error.code === 4001 || error.code === 'ACTION_REJECTED') {
        toastUserRejected();
      } else {
        toastTxError(txHash, error);
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [address, getContract]);

  const cancelListing = useCallback(async (listingId: number) => {
    if (!address) {
      toast.error('Connect wallet first');
      return;
    }

    setIsLoading(true);
    let txHash: `0x${string}` | undefined;

    try {
      const contract = await getContract();
      const tx = await contract.cancelListing(listingId);
      txHash = tx.hash as `0x${string}`;
      toastTxPending(txHash, 'Cancelling listing...');

      const receipt = await tx.wait();

      if (receipt.status === 1) {
        toastTxSuccess(txHash, 'Listing cancelled');
      } else {
        toastTxError(txHash, 'Transaction reverted');
      }

      return tx;
    } catch (error: any) {
      if (error.code === 4001 || error.code === 'ACTION_REJECTED') {
        toastUserRejected();
      } else {
        toastTxError(txHash, error);
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [address, getContract]);

  const withdrawOffer = useCallback(async (offerId: number) => {
    if (!address) {
      toast.error('Connect wallet first');
      return;
    }

    setIsLoading(true);
    let txHash: `0x${string}` | undefined;

    try {
      const contract = await getContract();
      const tx = await contract.withdrawOffer(offerId);
      txHash = tx.hash as `0x${string}`;
      toastTxPending(txHash, 'Withdrawing offer...');

      const receipt = await tx.wait();

      if (receipt.status === 1) {
        toastTxSuccess(txHash, 'Offer withdrawn');
      } else {
        toastTxError(txHash, 'Transaction reverted');
      }

      return tx;
    } catch (error: any) {
      if (error.code === 4001 || error.code === 'ACTION_REJECTED') {
        toastUserRejected();
      } else {
        toastTxError(txHash, error);
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [address, getContract]);

  const getListingInfo = useCallback(async (listingId: number) => {
    const contract = await getContract();
    return await contract.getListingInfo(listingId);
  }, [getContract]);

  return {
    submitOffer,
    createListing,
    finalizeListing,
    cancelListing,
    withdrawOffer,
    getListingInfo,
    isLoading
  };
};
