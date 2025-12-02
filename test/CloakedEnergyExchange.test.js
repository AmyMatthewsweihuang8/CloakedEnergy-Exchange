const { expect } = require("chai");
const { ethers, fhevm } = require("hardhat");

describe("CloakedEnergyExchange - Basic Functionality Tests", function () {
  let contract;
  let owner, supplier1, supplier2, buyer1, buyer2;

  const MIN_DURATION = 1 * 24 * 60 * 60; // 1 day
  const MAX_DURATION = 365 * 24 * 60 * 60; // 365 days
  const DEFAULT_DURATION = 30 * 24 * 60 * 60; // 30 days

  beforeEach(async function () {
    if (!fhevm.isMock) {
      throw new Error("This test must run in FHEVM mock environment");
    }

    await fhevm.initializeCLIApi();
    [owner, supplier1, supplier2, buyer1, buyer2] = await ethers.getSigners();

    const Factory = await ethers.getContractFactory("CloakedEnergyExchange");
    const deployed = await Factory.deploy();
    await deployed.waitForDeployment();
    contract = deployed;

    console.log(`Contract deployed at: ${await contract.getAddress()}`);
  });

  describe("Deployment", function () {
    it("should deploy contract successfully", async function () {
      expect(await contract.getAddress()).to.be.properAddress;
      console.log("Contract deployed at:", await contract.getAddress());
    });

    it("should return correct version", async function () {
      const version = await contract.version();
      expect(version).to.equal("CloakedEnergyExchange/2.0.0");
      console.log("Contract version:", version);
    });

    it("should have zero listings initially", async function () {
      const count = await contract.listingCount();
      expect(count).to.equal(0n);
      console.log("Initial listing count:", count.toString());
    });
  });

  describe("Create Listing (Plaintext)", function () {
    it("should create a listing with plaintext minimum price", async function () {
      const minPrice = 250000000000000000n; // 0.25 ETH in wei

      const tx = await contract.connect(supplier1).createListingPlaintext(
        "Cyber Genesis #001",
        "First edition cyberpunk art piece",
        "QmTestHash001",
        DEFAULT_DURATION,
        minPrice
      );

      const receipt = await tx.wait();
      expect(receipt.status).to.equal(1);

      const listingCount = await contract.listingCount();
      expect(listingCount).to.equal(1n);

      console.log("Listing created successfully");
    });

    it("should emit ListingCreated event", async function () {
      const minPrice = 100000000000000000n; // 0.1 ETH

      const tx = await contract.connect(supplier1).createListingPlaintext(
        "Test NFT",
        "Test description",
        "QmTestHash",
        DEFAULT_DURATION,
        minPrice
      );

      const receipt = await tx.wait();

      const event = receipt.logs.find(log => {
        try {
          const decoded = contract.interface.parseLog(log);
          return decoded.name === 'ListingCreated';
        } catch {
          return false;
        }
      });

      expect(event).to.not.be.undefined;
      const decoded = contract.interface.parseLog(event);
      expect(decoded.args.supplier).to.equal(supplier1.address);
      expect(decoded.args.energyType).to.equal("Test NFT");

      console.log("ListingCreated event emitted correctly");
    });

    it("should reject listing with duration too short", async function () {
      const shortDuration = 30 * 60; // 30 minutes (less than MIN_DURATION of 1 hour)

      await expect(
        contract.connect(supplier1).createListingPlaintext(
          "Test",
          "Test",
          "QmTest",
          shortDuration,
          100n
        )
      ).to.be.revertedWith("invalid duration");

      console.log("Short duration correctly rejected");
    });

    it("should reject listing with duration too long", async function () {
      const longDuration = 400 * 24 * 60 * 60; // 400 days (more than MAX_DURATION)

      await expect(
        contract.connect(supplier1).createListingPlaintext(
          "Test",
          "Test",
          "QmTest",
          longDuration,
          100n
        )
      ).to.be.revertedWith("invalid duration");

      console.log("Long duration correctly rejected");
    });

    it("should create multiple listings from different suppliers", async function () {
      // Supplier 1 creates listing
      await contract.connect(supplier1).createListingPlaintext(
        "NFT from Supplier 1",
        "Description 1",
        "QmHash1",
        DEFAULT_DURATION,
        100000000000000000n
      );

      // Supplier 2 creates listing
      await contract.connect(supplier2).createListingPlaintext(
        "NFT from Supplier 2",
        "Description 2",
        "QmHash2",
        DEFAULT_DURATION,
        200000000000000000n
      );

      const listingCount = await contract.listingCount();
      expect(listingCount).to.equal(2n);

      // Verify listing info
      const listing1 = await contract.getListingInfo(1);
      const listing2 = await contract.getListingInfo(2);

      expect(listing1.supplier).to.equal(supplier1.address);
      expect(listing2.supplier).to.equal(supplier2.address);

      console.log("Multiple listings created successfully");
    });
  });

  describe("Get Listing Info", function () {
    beforeEach(async function () {
      await contract.connect(supplier1).createListingPlaintext(
        "Test Collectible",
        "A rare digital collectible",
        "QmCollectibleHash",
        DEFAULT_DURATION,
        500000000000000000n // 0.5 ETH
      );
    });

    it("should return correct listing info", async function () {
      const info = await contract.getListingInfo(1);

      expect(info.supplier).to.equal(supplier1.address);
      expect(info.energyType).to.equal("Test Collectible");
      expect(info.details).to.equal("A rare digital collectible");
      expect(info.metadataHash).to.equal("QmCollectibleHash");
      expect(info.status).to.equal(0n); // Active
      expect(info.hasTopBid).to.equal(false);

      console.log("Listing info retrieved correctly");
    });

    it("should report listing as active", async function () {
      const isActive = await contract.isListingActive(1);
      expect(isActive).to.equal(true);
      console.log("Listing correctly reported as active");
    });

    it("should return positive time remaining", async function () {
      const timeRemaining = await contract.getTimeRemaining(1);
      expect(timeRemaining).to.be.gt(0n);
      console.log("Time remaining:", timeRemaining.toString(), "seconds");
    });
  });

  describe("Listing Status", function () {
    beforeEach(async function () {
      await contract.connect(supplier1).createListingPlaintext(
        "Status Test NFT",
        "Testing status changes",
        "QmStatusHash",
        MIN_DURATION, // Minimum duration for faster testing
        100000000000000000n
      );
    });

    it("should become inactive after expiration", async function () {
      // Advance time past listing end
      await ethers.provider.send("evm_increaseTime", [MIN_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      const isActive = await contract.isListingActive(1);
      expect(isActive).to.equal(false);

      const timeRemaining = await contract.getTimeRemaining(1);
      expect(timeRemaining).to.equal(0n);

      console.log("Listing correctly became inactive after expiration");
    });
  });
});
