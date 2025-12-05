const hre = require("hardhat");

async function main() {
  const listingId = process.env.LISTING_ID || 8;
  const contractAddress = "0x0d2F2adB7B2ef1e2B742089Be1214e45E44D5f83";

  console.log(`\nChecking listing ${listingId} at ${contractAddress}...\n`);

  const contract = await hre.ethers.getContractAt(
    "CloakedEnergyExchange",
    contractAddress
  );

  // Check version
  const version = await contract.version();
  console.log("Contract version:", version);

  // Get listing info
  const listingInfo = await contract.getListingInfo(listingId);
  const [
    supplier,
    energyType,
    details,
    metadataHash,
    status,
    openedAt,
    closesAt,
    offerCount,
    topBidder,
    hasTopBid
  ] = listingInfo;

  const statusNames = ["Active", "Finalized", "Cancelled", "Completed"];
  const now = Math.floor(Date.now() / 1000);

  console.log("\n=== Listing Info ===");
  console.log("Supplier:", supplier);
  console.log("Energy Type:", energyType);
  console.log("Details:", details);
  console.log("Status:", statusNames[status] || `Unknown (${status})`);
  console.log("Opened At:", new Date(Number(openedAt) * 1000).toISOString());
  console.log("Closes At:", new Date(Number(closesAt) * 1000).toISOString());
  console.log("Current Time:", new Date(now * 1000).toISOString());
  console.log("Time Remaining:", Number(closesAt) - now, "seconds");
  console.log("Is Expired:", now >= Number(closesAt));
  console.log("Offer Count:", Number(offerCount));
  console.log("Top Bidder:", topBidder);
  console.log("Has Top Bid:", hasTopBid);

  // Check if listing is active
  try {
    const isActive = await contract.isListingActive(listingId);
    console.log("\nisListingActive():", isActive);
  } catch (e) {
    console.log("\nisListingActive() error:", e.message);
  }

  // Check time remaining
  try {
    const timeRemaining = await contract.getTimeRemaining(listingId);
    console.log("getTimeRemaining():", Number(timeRemaining), "seconds");
  } catch (e) {
    console.log("getTimeRemaining() error:", e.message);
  }

  console.log("\n=== Diagnosis ===");
  if (status !== 0n) {
    console.log("ISSUE: Listing status is not Active (0)");
  }
  if (now >= Number(closesAt)) {
    console.log("ISSUE: Listing has expired (closesAt passed)");
  }
  if (status === 0n && now < Number(closesAt)) {
    console.log("Listing appears to be active. Check FHE proof validation.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
