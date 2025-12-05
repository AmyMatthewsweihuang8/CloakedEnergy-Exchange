const hre = require("hardhat");

async function main() {
  const contractAddress = "0x0d2F2adB7B2ef1e2B742089Be1214e45E44D5f83";
  const contract = await hre.ethers.getContractAt(
    "CloakedEnergyExchange",
    contractAddress
  );

  const listingCount = await contract.listingCount();
  const offerCount = await contract.offerCount();

  console.log("Listing count:", Number(listingCount));
  console.log("Offer count:", Number(offerCount));

  // Check all active listings
  console.log("\n=== Checking all listings ===");
  for (let i = 1; i <= Number(listingCount); i++) {
    try {
      const isActive = await contract.isListingActive(i);
      const info = await contract.getListingInfo(i);
      const statusNames = ["Active", "Finalized", "Cancelled", "Completed"];
      console.log(`Listing ${i}: ${info[1]} - Status: ${statusNames[info[4]]} - isActive: ${isActive}`);
    } catch (e) {
      console.log(`Listing ${i}: Error - ${e.message}`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
