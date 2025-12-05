const hre = require("hardhat");
require("dotenv").config();

async function main() {
  const contractAddress = process.env.CLOAKED_ENERGY_EXCHANGE_ADDRESS;

  if (!contractAddress || contractAddress === "") {
    console.error("Contract address not found in .env");
    process.exit(1);
  }

  console.log("Creating digital collectible auction listings...");
  console.log("Contract:", contractAddress);

  const [signer] = await hre.ethers.getSigners();
  console.log("Using account:", signer.address);

  const CloakedEnergyExchange = await hre.ethers.getContractFactory("CloakedEnergyExchange");
  const contract = CloakedEnergyExchange.attach(contractAddress);

  // 30 days duration
  const durationInSeconds = 30 * 24 * 60 * 60;

  // Auction listings for digital collectibles
  // minPrice is in wei units but fits in uint64 (max ~18.4 ETH)
  const listings = [
    {
      energyType: "Cyber Genesis #001",
      details: "First edition cyberpunk art piece. Rare holographic variant with animated elements.",
      metadataHash: "QmCyberGenesis001Hash",
      minPrice: 250000000000000000n // 0.25 ETH in wei
    },
    {
      energyType: "Neon Dreams Collection",
      details: "Complete set of 5 neon-themed digital artworks. Limited to 100 sets worldwide.",
      metadataHash: "QmNeonDreamsCollectionHash",
      minPrice: 450000000000000000n // 0.45 ETH in wei
    },
    {
      energyType: "Quantum Realm Avatar",
      details: "Exclusive metaverse avatar with quantum particle effects. Includes cross-platform compatibility.",
      metadataHash: "QmQuantumRealmAvatarHash",
      minPrice: 680000000000000000n // 0.68 ETH in wei
    },
    {
      energyType: "Digital Dynasty Land",
      details: "Premium virtual land parcel in Digital Dynasty metaverse. 10x10 plot with building rights.",
      metadataHash: "QmDigitalDynastyLandHash",
      minPrice: 920000000000000000n // 0.92 ETH in wei
    },
    {
      energyType: "Synthwave Beats #42",
      details: "Exclusive music NFT with full commercial rights. Includes stems and remix license.",
      metadataHash: "QmSynthwaveBeats42Hash",
      minPrice: 150000000000000000n // 0.15 ETH in wei
    },
    {
      energyType: "Pixel Legends Hero",
      details: "Legendary tier hero character for Pixel Legends game. Max level stats and unique abilities.",
      metadataHash: "QmPixelLegendsHeroHash",
      minPrice: 380000000000000000n // 0.38 ETH in wei
    }
  ];

  console.log("\nCreating auction listings...\n");

  for (let i = 0; i < listings.length; i++) {
    const listing = listings[i];

    try {
      console.log(`Creating listing ${i + 1}/${listings.length}: ${listing.energyType}`);
      console.log(`  Min bid: ${Number(listing.minPrice) / 1e18} ETH`);

      const tx = await contract.createListingPlaintext(
        listing.energyType,
        listing.details,
        listing.metadataHash,
        durationInSeconds,
        listing.minPrice
      );

      console.log("  Tx hash:", tx.hash);
      const receipt = await tx.wait();
      console.log("  Confirmed in block:", receipt.blockNumber);

      // Wait between transactions
      await new Promise(resolve => setTimeout(resolve, 3000));
    } catch (error) {
      console.error(`  Failed: ${error.message}`);
    }
  }

  const listingCount = await contract.listingCount();
  console.log("\nTotal listings:", listingCount.toString());

  // Display all listings
  console.log("\n--- All Auction Listings ---\n");

  for (let i = 1; i <= listingCount; i++) {
    const info = await contract.getListingInfo(i);
    const timeRemaining = await contract.getTimeRemaining(i);
    const daysRemaining = Math.floor(Number(timeRemaining) / 86400);

    console.log(`#${i}: ${info[1]}`);
    console.log(`   ${info[2].substring(0, 60)}...`);
    console.log(`   Supplier: ${info[0].slice(0, 10)}...`);
    console.log(`   Offers: ${info[7]} | Ends in: ${daysRemaining} days`);
    console.log(`   Status: ${info[4] === 0n ? 'Active' : 'Closed'}`);
    console.log();
  }

  console.log("Done!");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
