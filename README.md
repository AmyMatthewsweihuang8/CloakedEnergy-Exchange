# VaultBid

> Privacy-Preserving Sealed-Bid Auction Platform powered by Zama's Fully Homomorphic Encryption (FHE)

VaultBid is a decentralized auction marketplace that enables completely private, sealed-bid auctions for digital collectibles. Built on Zama's fhEVM, all bids remain encrypted on-chain throughout the entire auction lifecycle - from submission to winner determination. The smart contract performs encrypted comparisons without ever decrypting individual bids, ensuring true privacy for all participants.

---

## Table of Contents

- [Features](#features)
- [Architecture Overview](#architecture-overview)
- [Technical Stack](#technical-stack)
- [Smart Contract](#smart-contract)
  - [Contract Architecture](#contract-architecture)
  - [Data Structures](#data-structures)
  - [Core Functions](#core-functions)
  - [FHE Operations](#fhe-operations)
  - [Events](#events)
  - [Access Control](#access-control)
- [Frontend Application](#frontend-application)
  - [FHE Integration](#fhe-integration)
  - [Contract Interaction Layer](#contract-interaction-layer)
- [Privacy Model](#privacy-model)
- [Installation](#installation)
- [Development](#development)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project Structure](#project-structure)
- [Dependencies](#dependencies)
- [Roadmap](#roadmap)
- [License](#license)

---

## Features

| Feature | Description |
|---------|-------------|
| **Sealed-Bid Auctions** | All bids are encrypted client-side before submission - no one can see bid amounts during the auction |
| **On-Chain FHE** | Encrypted bid comparisons happen entirely on-chain using Zama's FHE library |
| **Zero-Knowledge Proofs** | Each encrypted bid includes a cryptographic proof of validity |
| **Winner Determination** | Smart contract determines the highest bid without decrypting any losing bids |
| **Permissioned Decryption** | Only the winning bid is decrypted after auction finalization |
| **Modern Web3 UX** | Seamless wallet connection with RainbowKit and real-time auction updates |

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              VaultBid Architecture                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌──────────────┐     ┌──────────────────┐     ┌──────────────────────────┐ │
│  │   Browser    │     │   Zama FHE SDK   │     │    Ethereum Sepolia      │ │
│  │              │────▶│                  │────▶│                          │ │
│  │  React App   │     │  WASM Modules    │     │  CloakedEnergyExchange   │ │
│  │  + Wagmi     │     │  - tfhe_bg.wasm  │     │  Smart Contract          │ │
│  │  + ethers.js │     │  - kms_lib.wasm  │     │                          │ │
│  └──────────────┘     └──────────────────┘     └──────────────────────────┘ │
│         │                      │                          │                  │
│         │                      │                          │                  │
│         ▼                      ▼                          ▼                  │
│  ┌──────────────────────────────────────────────────────────────────────┐   │
│  │                         Data Flow                                     │   │
│  │                                                                       │   │
│  │  1. User enters bid amount (plaintext)                                │   │
│  │  2. FHE SDK encrypts bid → euint64 + proof                           │   │
│  │  3. Encrypted bid submitted to smart contract                         │   │
│  │  4. Contract stores encrypted bid, compares with FHE.gt()            │   │
│  │  5. Winner determined via encrypted comparisons                       │   │
│  │  6. Only winning bid decrypted after finalization                     │   │
│  └──────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Technical Stack

### Smart Contracts

| Component | Version | Purpose |
|-----------|---------|---------|
| Solidity | 0.8.27 | Smart contract language |
| Hardhat | 2.26.3 | Development framework |
| @fhevm/solidity | 0.9.1 | Zama FHE library |
| @fhevm/hardhat-plugin | 0.3.0-1 | Hardhat FHE integration |
| @openzeppelin/contracts | 5.0.2 | Security utilities |
| EVM Version | Cancun | Target EVM |
| Optimizer | Enabled (200 runs) | With viaIR |

### Frontend

| Component | Version | Purpose |
|-----------|---------|---------|
| React | 18.3.1 | UI framework |
| TypeScript | 5.8.3 | Type safety |
| Vite | 5.4.19 | Build tool |
| Tailwind CSS | 3.4.17 | Styling |
| shadcn/ui | - | Component library |
| Wagmi | 2.18.1 | React hooks for Ethereum |
| RainbowKit | 2.2.9 | Wallet connection |
| ethers.js | 6.15.0 | Contract interaction |
| Viem | 2.38.3 | Ethereum utilities |
| @zama-fhe/relayer-sdk | 0.3.0-5 | FHE encryption SDK |

### Infrastructure

| Component | Details |
|-----------|---------|
| Network | Ethereum Sepolia Testnet (Chain ID: 11155111) |
| Hosting | Vercel |
| Contract Address | `0x0d2F2adB7B2ef1e2B742089Be1214e45E44D5f83` |

---

## Smart Contract

### Contract Architecture

The `CloakedEnergyExchange` contract implements a sealed-bid auction system where:

1. **Sellers** create auction listings with optional encrypted minimum prices
2. **Bidders** submit encrypted bids with cryptographic proofs
3. **FHE Operations** compare encrypted values without decryption
4. **Winner** is determined and their bid is decrypted upon finalization

```
CloakedEnergyExchange.sol (467 lines)
├── Inherits: ZamaEthereumConfig
├── Version: 2.0.0
│
├── State Variables
│   ├── listingCount (uint256)
│   ├── offerCount (uint256)
│   ├── listings (mapping)
│   ├── offers (mapping)
│   ├── listingOffers (mapping)
│   └── buyerOffers (mapping)
│
├── Constants
│   ├── MIN_LISTING_DURATION = 1 hour
│   └── MAX_LISTING_DURATION = 90 days
│
├── Modifiers
│   ├── onlySupplier(listingId)
│   ├── listingActive(listingId)
│   └── listingClosed(listingId)
│
└── Functions (see Core Functions section)
```

### Data Structures

#### ListingStatus Enum

```solidity
enum ListingStatus {
    Active,      // 0 - Auction is live
    Finalized,   // 1 - Winner determined
    Cancelled,   // 2 - Cancelled by supplier
    Completed    // 3 - Settlement complete
}
```

#### EnergyListing Struct

```solidity
struct EnergyListing {
    uint256 listingId;        // Unique identifier
    address supplier;         // Seller address
    string energyType;        // Item title
    string details;           // Item description
    string metadataHash;      // IPFS hash for metadata
    ListingStatus status;     // Current status
    uint256 openedAt;         // Auction start timestamp
    uint256 closesAt;         // Auction end timestamp
    euint64 minPrice;         // Encrypted minimum price
    bool hasMinimum;          // Whether min price is set
    euint64 topOffer;         // Encrypted highest bid
    address topBidder;        // Current leading bidder
    bool hasTopBid;           // Whether any valid bid exists
    uint256 offerCount;       // Total number of bids
    bool isCompleted;         // Settlement flag
}
```

#### Offer Struct

```solidity
struct Offer {
    uint256 offerId;          // Unique identifier
    uint256 listingId;        // Associated auction
    address buyer;            // Bidder address
    euint64 offerAmount;      // Encrypted bid amount
    ebool meetsMinimum;       // Encrypted: bid >= minPrice
    ebool isLeading;          // Encrypted: is highest bid
    uint256 submittedAt;      // Submission timestamp
    bool isProcessed;         // Processing flag
    bool isWithdrawn;         // Withdrawal flag
}
```

### Core Functions

#### Auction Creation

```solidity
// Create listing with encrypted minimum price
function createListing(
    string calldata energyType,
    string calldata details,
    string calldata metadataHash,
    uint256 duration,
    externalEuint64 minPriceExt,
    bytes calldata proof
) external returns (uint256 listingId)

// Create listing with plaintext minimum price (for testing)
function createListingPlaintext(
    string calldata energyType,
    string calldata details,
    string calldata metadataHash,
    uint256 duration,
    uint64 minPricePlain
) external returns (uint256 listingId)
```

#### Bid Submission

```solidity
function submitOffer(
    uint256 listingId,
    externalEuint64 offerAmountExt,  // Encrypted bid
    bytes calldata proof              // Validity proof
) external listingActive(listingId) returns (uint256 offerId)
```

**Internal FHE Logic:**
1. Convert external input: `FHE.fromExternal(offerAmountExt, proof)`
2. Check minimum: `FHE.ge(offerAmount, listing.minPrice)`
3. Compare with top: `FHE.gt(offerAmount, listing.topOffer)`
4. Update conditionally: `FHE.select(isLeading, offerAmount, listing.topOffer)`

#### Auction Finalization

```solidity
function finalizeListing(uint256 listingId)
    external
    listingClosed(listingId)
    onlySupplier(listingId)
```

**Actions:**
- Sets status to `Finalized`
- Grants decryption permissions to winner and supplier
- Makes winning bid publicly decryptable via `FHE.makePubliclyDecryptable()`

#### Other Functions

| Function | Purpose |
|----------|---------|
| `cancelListing(listingId)` | Cancel auction (only if no bids) |
| `completeListing(listingId)` | Mark settlement complete |
| `withdrawOffer(offerId)` | Withdraw non-winning bid |
| `getListingInfo(listingId)` | Query auction details |
| `getOfferInfo(offerId)` | Query bid details |
| `getTimeRemaining(listingId)` | Get seconds until close |
| `isListingActive(listingId)` | Check if auction is live |

### FHE Operations

The contract uses these Zama FHE operations:

| Operation | Usage |
|-----------|-------|
| `FHE.fromExternal()` | Convert encrypted input with proof validation |
| `FHE.asEuint64()` | Convert plaintext to encrypted value |
| `FHE.ge()` | Encrypted greater-than-or-equal comparison |
| `FHE.gt()` | Encrypted greater-than comparison |
| `FHE.and()` | Encrypted boolean AND |
| `FHE.select()` | Conditional selection based on encrypted boolean |
| `FHE.allowThis()` | Grant contract decryption permission |
| `FHE.allow()` | Grant address decryption permission |
| `FHE.makePubliclyDecryptable()` | Enable public decryption |
| `FHE.toBytes32()` | Convert to bytes32 for events |

### Events

```solidity
event ListingCreated(
    uint256 indexed listingId,
    address indexed supplier,
    string energyType,
    uint256 closesAt
);

event OfferSubmitted(
    uint256 indexed offerId,
    uint256 indexed listingId,
    address indexed buyer,
    bytes32 offerHandle        // Encrypted handle (not the value)
);

event ListingFinalized(
    uint256 indexed listingId,
    address indexed winner,
    bytes32 topOfferHandle
);

event ListingCancelled(uint256 indexed listingId);

event ListingCompleted(
    uint256 indexed listingId,
    address indexed winner,
    address indexed supplier
);

event OfferWithdrawn(uint256 indexed offerId, address indexed buyer);
```

### Access Control

| Action | Who Can Do It |
|--------|---------------|
| Create listing | Anyone |
| Submit bid | Anyone except the supplier |
| Finalize listing | Only supplier (after close time) |
| Cancel listing | Only supplier (if no bids) |
| Complete listing | Supplier or winner |
| Withdraw bid | Only bid owner (non-winners) |

---

## Frontend Application

### FHE Integration

The frontend uses Zama's Relayer SDK for client-side encryption:

**SDK Loading** (via CDN):
```html
<script src="https://cdn.zama.org/relayer-sdk-js/0.3.0-5/relayer-sdk-js.umd.cjs"></script>
```

**WASM Modules** (in `/public`):
- `tfhe_bg.wasm` - TFHE library
- `kms_lib_bg.wasm` - Key management

**Encryption Flow** (`src/lib/fhe.ts`):

```typescript
// Initialize FHE SDK
export const initializeFHE = async (provider?: any) => {
    const sdk = getSDK();
    const { initSDK, createInstance, SepoliaConfig } = sdk;
    await initSDK();
    const config = { ...SepoliaConfig, network: ethereumProvider };
    fheInstance = await createInstance(config);
    return fheInstance;
};

// Encrypt bid amount
export const encryptUint64 = async (
    value: number | bigint,
    userAddress: Address,
    provider?: any
): Promise<{ handle: `0x${string}`; proof: `0x${string}` }> => {
    const instance = await getInstance(provider);
    const input = instance.createEncryptedInput(contractAddr, userAddr);
    input.add64(BigInt(value));
    const { handles, inputProof } = await input.encrypt();
    return {
        handle: bytesToHex(handles[0]),
        proof: bytesToHex(inputProof),
    };
};

// Request decryption (for publicly decryptable values)
export const requestDecryption = async (handle: string): Promise<bigint> => {
    const values = await instance.publicDecrypt([handle]);
    return BigInt(values[handle] || 0);
};
```

### Contract Interaction Layer

The `useCloakedEnergy` hook (`src/hooks/useCloakedEnergy.ts`) provides:

```typescript
const {
    submitOffer,      // Submit encrypted bid
    createListing,    // Create new auction
    finalizeListing,  // Close auction
    cancelListing,    // Cancel auction
    withdrawOffer,    // Withdraw bid
    getListingInfo,   // Query auction
    isLoading         // Loading state
} = useCloakedEnergy();
```

**Bid Submission Flow:**

```typescript
const submitOffer = async (listingId: number, offerAmount: number) => {
    // 1. Initialize FHE
    await initializeFHE();

    // 2. Encrypt bid amount
    const encrypted = await encryptUint64(offerAmount, address);

    // 3. Submit to contract
    const tx = await contract.submitOffer(
        listingId,
        encrypted.handle,
        encrypted.proof
    );

    // 4. Wait for confirmation
    await tx.wait();
};
```

---

## Privacy Model

### What Remains Private

| Data | Privacy Status |
|------|----------------|
| Individual bid amounts | Encrypted until finalization |
| Bid comparisons | Computed on encrypted data |
| Your bid ranking | Never revealed |
| Losing bid amounts | Never decrypted |
| Minimum price (if encrypted) | Only revealed if no winner |

### What Is Public

| Data | Visibility |
|------|------------|
| Bidder addresses | Public |
| Total bid count | Public |
| Auction metadata | Public |
| Winning bid amount | After finalization |
| Winner address | After finalization |

### Cryptographic Guarantees

1. **Semantic Security**: Encrypted values are indistinguishable from random data
2. **Proof of Validity**: Each bid includes a cryptographic proof that the encryption is well-formed
3. **Permissioned Decryption**: Only authorized parties can decrypt specific values
4. **Non-Malleability**: Encrypted bids cannot be modified without detection

---

## Installation

### Prerequisites

- Node.js 18+
- npm or yarn
- MetaMask or compatible Web3 wallet
- Sepolia testnet ETH ([Faucet](https://sepoliafaucet.com/))

### Clone Repository

```bash
git clone https://github.com/your-repo/VaultBid.git
cd VaultBid
```

### Install Dependencies

```bash
# Root (smart contracts)
npm install

# Frontend
cd frontend
npm install
```

### Environment Configuration

**Root `.env`:**
```env
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
PRIVATE_KEY=your_private_key_here
ETHERSCAN_API_KEY=your_etherscan_api_key
CLOAKED_ENERGY_EXCHANGE_ADDRESS=0x0d2F2adB7B2ef1e2B742089Be1214e45E44D5f83
```

**Frontend `.env`:**
```env
VITE_CONTRACT_ADDRESS=0x0d2F2adB7B2ef1e2B742089Be1214e45E44D5f83
```

---

## Development

### Run Local Frontend

```bash
cd frontend
npm run dev
```
Visit `http://localhost:8080`

### Compile Contracts

```bash
npm run compile
# or
npx hardhat compile
```

### Run Local Hardhat Node

```bash
npm run node
# or
npx hardhat node
```

### Deploy to Local Network

```bash
npm run deploy:local
```

---

## Testing

### Unit Tests

The project includes 45 comprehensive test cases across 3 test files:

```bash
npm run test
# or
npx hardhat test
```

**Test Files:**

| File | Test Count | Coverage |
|------|------------|----------|
| `CloakedEnergyExchange.test.js` | 12 tests | Basic functionality |
| `CloakedEnergyExchange.offer.test.js` | 16 tests | Encrypted offers |
| `CloakedEnergyExchange.finalize.test.js` | 17 tests | Finalization & lifecycle |

**Test Categories:**

- **Deployment Tests**: Contract deployment verification
- **Listing Tests**: Create, cancel, finalize auctions
- **Offer Tests**: Submit encrypted bids, validation
- **FHE Operation Tests**: Encrypted comparisons, permissions
- **Lifecycle Tests**: Full auction workflow
- **Edge Cases**: Zero values, max values, error handling

### Running Specific Tests

```bash
# Run single test file
npx hardhat test test/CloakedEnergyExchange.test.js

# Run with verbose output
npx hardhat test --verbose

# Run with gas reporting
npx hardhat test --gas
```

---

## Deployment

### Deploy to Sepolia

```bash
npm run deploy
# or
npx hardhat run scripts/deploy.js --network sepolia
```

The deployment script automatically:
1. Deploys the contract
2. Updates `.env` with new address
3. Updates `frontend/.env`
4. Attempts Etherscan verification

### Create Test Listings

```bash
node scripts/createListings.js
```

This creates 6 sample NFT-style auction listings for testing.

### Verify on Etherscan

```bash
npx hardhat verify --network sepolia CONTRACT_ADDRESS
```

### Deploy Frontend to Vercel

```bash
cd frontend
npm run build
# Deploy via Vercel CLI or GitHub integration
```

---

## Project Structure

```
VaultBid/
├── contracts/
│   └── CloakedEnergyExchange.sol    # Main auction contract
│
├── test/
│   ├── CloakedEnergyExchange.test.js         # Basic tests
│   ├── CloakedEnergyExchange.offer.test.js   # Offer tests
│   └── CloakedEnergyExchange.finalize.test.js # Lifecycle tests
│
├── scripts/
│   ├── deploy.js                    # Deployment script
│   └── createListings.js            # Test data creation
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Navbar.tsx           # Navigation + wallet
│   │   │   ├── Hero.tsx             # Landing section
│   │   │   ├── AuctionGrid.tsx      # Auction list view
│   │   │   ├── AuctionCard.tsx      # Individual auction
│   │   │   └── HowItWorks.tsx       # Educational content
│   │   │
│   │   ├── lib/
│   │   │   ├── fhe.ts               # FHE encryption utilities
│   │   │   ├── contractABI.ts       # Contract ABI & address
│   │   │   └── toast-utils.ts       # Notification helpers
│   │   │
│   │   ├── hooks/
│   │   │   └── useCloakedEnergy.ts  # Contract interaction hook
│   │   │
│   │   ├── pages/
│   │   │   └── Index.tsx            # Main page
│   │   │
│   │   └── providers/
│   │       └── Web3Provider.tsx     # Wagmi/RainbowKit setup
│   │
│   ├── public/
│   │   ├── tfhe_bg.wasm             # FHE WASM module
│   │   └── kms_lib_bg.wasm          # KMS WASM module
│   │
│   ├── vercel.json                  # Vercel config (SPA routing)
│   ├── vite.config.ts               # Vite configuration
│   ├── tailwind.config.ts           # Tailwind configuration
│   └── package.json
│
├── artifacts/                        # Compiled contracts
├── cache/                           # Hardhat cache
├── hardhat.config.js                # Hardhat configuration
├── package.json
├── .env                             # Environment variables
└── README.md
```

---

## Dependencies

### Smart Contract Dependencies

```json
{
  "dependencies": {
    "@fhevm/solidity": "^0.9.1",
    "@openzeppelin/contracts": "^5.0.2",
    "ethers": "^6.13.4"
  },
  "devDependencies": {
    "@fhevm/hardhat-plugin": "0.3.0-1",
    "@fhevm/mock-utils": "0.3.0-1",
    "@nomicfoundation/hardhat-toolbox": "^5.0.0",
    "@zama-fhe/relayer-sdk": "0.3.0-5",
    "hardhat": "^2.26.3",
    "chai": "^4.2.0",
    "dotenv": "^16.4.5"
  }
}
```

### Frontend Dependencies

```json
{
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.30.1",
    "wagmi": "^2.18.1",
    "@rainbow-me/rainbowkit": "^2.2.9",
    "viem": "^2.38.3",
    "ethers": "^6.15.0",
    "@tanstack/react-query": "^5.83.0",
    "sonner": "^1.7.4",
    "tailwind-merge": "^2.6.0",
    "zod": "^3.25.76",
    // + 30 @radix-ui components
  },
  "devDependencies": {
    "vite": "^5.4.19",
    "typescript": "^5.8.3",
    "tailwindcss": "^3.4.17",
    "@vitejs/plugin-react-swc": "^3.11.0"
  }
}
```

---

## Roadmap

- [x] Core auction contract with FHE
- [x] Frontend with wallet integration
- [x] Sepolia testnet deployment
- [x] Comprehensive unit tests
- [ ] Mainnet deployment
- [ ] Multi-chain support (Polygon, Arbitrum)
- [ ] NFT minting integration
- [ ] Auction history & analytics dashboard
- [ ] Bid retraction mechanism
- [ ] Reserve price auctions
- [ ] Dutch auction support
- [ ] Mobile app (React Native)

---

## Security Considerations

> **Warning**: This project is deployed on Sepolia testnet for demonstration purposes. The smart contracts have not been professionally audited.

- Do not use with real assets without security audits
- Private keys in `.env` files should never be committed
- FHE provides computational privacy, not anonymity (addresses are public)
- Contract owner has no special privileges over auctions

---

## License

This project is licensed under the MIT License.

---

## Acknowledgments

- **[Zama](https://www.zama.ai/)** - FHE technology and fhEVM
- **[OpenZeppelin](https://openzeppelin.com/)** - Smart contract security patterns
- **[RainbowKit](https://rainbowkit.com/)** - Wallet connection UX
- **[shadcn/ui](https://ui.shadcn.com/)** - Beautiful UI components

---

## Links

| Resource | URL |
|----------|-----|
| Live Demo | [vaultbid-ashy.vercel.app](https://vaultbid-ashy.vercel.app/) |
| Contract (Sepolia) | [0x0d2F2adB7B2ef1e2B742089Be1214e45E44D5f83](https://sepolia.etherscan.io/address/0x0d2F2adB7B2ef1e2B742089Be1214e45E44D5f83) |
| Zama fhEVM Docs | [docs.zama.ai/fhevm](https://docs.zama.ai/fhevm) |

---

**Built with Zama FHE Technology**
