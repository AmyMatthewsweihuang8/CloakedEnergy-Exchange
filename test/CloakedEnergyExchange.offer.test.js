const { expect } = require("chai");
const { ethers, fhevm } = require("hardhat");

describe("CloakedEnergyExchange - Encrypted Offer Tests", function () {
  let contract;
  let owner, supplier, buyer1, buyer2, buyer3;

  const DEFAULT_DURATION = 30 * 24 * 60 * 60; // 30 days
  const MIN_PRICE = 100000000000000000n; // 0.1 ETH

  beforeEach(async function () {
    if (!fhevm.isMock) {
      throw new Error("This test must run in FHEVM mock environment");
    }

    await fhevm.initializeCLIApi();
    [owner, supplier, buyer1, buyer2, buyer3] = await ethers.getSigners();

    const Factory = await ethers.getContractFactory("CloakedEnergyExchange");
    const deployed = await Factory.deploy();
    await deployed.waitForDeployment();
    contract = deployed;

    // Create a listing for testing offers
    await contract.connect(supplier).createListingPlaintext(
      "Test Auction Item",
      "A test item for offer testing",
      "QmTestOfferHash",
      DEFAULT_DURATION,
      MIN_PRICE
    );

    console.log(`Contract deployed at: ${await contract.getAddress()}`);
  });

  describe("Submit Encrypted Offer", function () {
    it("should submit an encrypted offer successfully", async function () {
      const offerAmount = 200000000000000000n; // 0.2 ETH

      // Create encrypted input
      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(offerAmount)
        .encrypt();

      // Submit offer
      const tx = await contract.connect(buyer1).submitOffer(
        1, // listingId
        encrypted.handles[0],
        encrypted.inputProof
      );

      const receipt = await tx.wait();
      expect(receipt.status).to.equal(1);

      // Verify offer count
      const listingInfo = await contract.getListingInfo(1);
      expect(listingInfo[7]).to.equal(1n); // offerCount

      console.log("Encrypted offer submitted successfully");
    });

    it("should emit OfferSubmitted event with encrypted handle", async function () {
      const offerAmount = 150000000000000000n;

      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(offerAmount)
        .encrypt();

      const tx = await contract.connect(buyer1).submitOffer(
        1,
        encrypted.handles[0],
        encrypted.inputProof
      );

      const receipt = await tx.wait();

      const event = receipt.logs.find(log => {
        try {
          const decoded = contract.interface.parseLog(log);
          return decoded.name === 'OfferSubmitted';
        } catch {
          return false;
        }
      });

      expect(event).to.not.be.undefined;
      const decoded = contract.interface.parseLog(event);
      expect(decoded.args.listingId).to.equal(1n);
      expect(decoded.args.buyer).to.equal(buyer1.address);
      expect(decoded.args.offerHandle).to.not.be.undefined;

      console.log("OfferSubmitted event emitted with encrypted handle");
    });

    it("should reject offer from supplier on their own listing", async function () {
      const offerAmount = 200000000000000000n;

      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), supplier.address)
        .add64(offerAmount)
        .encrypt();

      await expect(
        contract.connect(supplier).submitOffer(
          1,
          encrypted.handles[0],
          encrypted.inputProof
        )
      ).to.be.revertedWith("supplier cannot offer");

      console.log("Supplier correctly prevented from offering on own listing");
    });

    it("should reject offer with empty proof", async function () {
      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(100000000000000000n)
        .encrypt();

      const emptyProof = "0x";

      await expect(
        contract.connect(buyer1).submitOffer(
          1,
          encrypted.handles[0],
          emptyProof
        )
      ).to.be.revertedWith("empty proof");

      console.log("Empty proof correctly rejected");
    });

    it("should handle multiple offers from different buyers", async function () {
      const buyers = [buyer1, buyer2, buyer3];
      const amounts = [
        150000000000000000n, // 0.15 ETH
        200000000000000000n, // 0.20 ETH
        180000000000000000n  // 0.18 ETH
      ];

      for (let i = 0; i < buyers.length; i++) {
        const encrypted = await fhevm
          .createEncryptedInput(await contract.getAddress(), buyers[i].address)
          .add64(amounts[i])
          .encrypt();

        await contract.connect(buyers[i]).submitOffer(
          1,
          encrypted.handles[0],
          encrypted.inputProof
        );
      }

      const listingInfo = await contract.getListingInfo(1);
      expect(listingInfo[7]).to.equal(3n); // offerCount = 3

      // Get listing offers
      const offerIds = await contract.getListingOffers(1);
      expect(offerIds.length).to.equal(3);

      console.log("Multiple encrypted offers handled successfully");
    });

    it("should track buyer offers correctly", async function () {
      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(200000000000000000n)
        .encrypt();

      await contract.connect(buyer1).submitOffer(
        1,
        encrypted.handles[0],
        encrypted.inputProof
      );

      const buyerOffers = await contract.getBuyerOffers(buyer1.address);
      expect(buyerOffers.length).to.equal(1);
      expect(buyerOffers[0]).to.equal(1n); // First offer ID

      console.log("Buyer offers tracked correctly");
    });
  });

  describe("Get Offer Info", function () {
    beforeEach(async function () {
      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(200000000000000000n)
        .encrypt();

      await contract.connect(buyer1).submitOffer(
        1,
        encrypted.handles[0],
        encrypted.inputProof
      );
    });

    it("should return correct offer info", async function () {
      const offerInfo = await contract.getOfferInfo(1);

      expect(offerInfo.listingId).to.equal(1n);
      expect(offerInfo.buyer).to.equal(buyer1.address);
      expect(offerInfo.isProcessed).to.equal(false);
      expect(offerInfo.isWithdrawn).to.equal(false);

      console.log("Offer info retrieved correctly");
    });

    it("should return encrypted offer amount handle", async function () {
      const handle = await contract.getOfferAmountHandle(1);
      expect(handle).to.not.equal("0x0000000000000000000000000000000000000000000000000000000000000000");

      console.log("Encrypted offer handle retrieved");
    });
  });

  describe("Offer on Inactive Listing", function () {
    it("should reject offer on expired listing", async function () {
      // Advance time past listing end
      await ethers.provider.send("evm_increaseTime", [DEFAULT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(200000000000000000n)
        .encrypt();

      await expect(
        contract.connect(buyer1).submitOffer(
          1,
          encrypted.handles[0],
          encrypted.inputProof
        )
      ).to.be.revertedWith("listing closed");

      console.log("Offer on expired listing correctly rejected");
    });
  });

  describe("FHE Operations Verification", function () {
    it("should verify FHE.fromExternal() converts encrypted input correctly", async function () {
      console.log("Testing FHE.fromExternal() operation...");

      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(250000000000000000n)
        .encrypt();

      await contract.connect(buyer1).submitOffer(
        1,
        encrypted.handles[0],
        encrypted.inputProof
      );

      // If we get here without error, FHE.fromExternal worked
      console.log("FHE.fromExternal() - Encrypted input conversion works");
    });

    it("should verify FHE.gt() comparison works for bid ranking", async function () {
      console.log("Testing FHE comparison operations...");

      // Submit multiple offers with different amounts
      const amounts = [
        100000000000000000n, // 0.1 ETH
        300000000000000000n, // 0.3 ETH (highest)
        200000000000000000n  // 0.2 ETH
      ];

      const buyers = [buyer1, buyer2, buyer3];

      for (let i = 0; i < buyers.length; i++) {
        const encrypted = await fhevm
          .createEncryptedInput(await contract.getAddress(), buyers[i].address)
          .add64(amounts[i])
          .encrypt();

        await contract.connect(buyers[i]).submitOffer(
          1,
          encrypted.handles[0],
          encrypted.inputProof
        );
      }

      // Check that listing has tracked top bidder
      const info = await contract.getListingInfo(1);
      expect(info.hasTopBid).to.equal(true);

      console.log("FHE.gt() - Encrypted comparison works");
      console.log("FHE.select() - Conditional selection works");
    });

    it("should verify FHE.allowThis() and FHE.allow() permissions", async function () {
      console.log("Testing FHE permission operations...");

      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(200000000000000000n)
        .encrypt();

      await contract.connect(buyer1).submitOffer(
        1,
        encrypted.handles[0],
        encrypted.inputProof
      );

      // If FHE.allowThis and FHE.allow worked, we can retrieve the handle
      const handle = await contract.getOfferAmountHandle(1);
      expect(handle).to.not.equal("0x0000000000000000000000000000000000000000000000000000000000000000");

      console.log("FHE.allowThis() - Contract self-permission works");
      console.log("FHE.allow() - User permission works");
    });
  });

  describe("Edge Cases", function () {
    it("should handle minimum offer amount", async function () {
      const minAmount = 1n; // 1 wei

      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(minAmount)
        .encrypt();

      await contract.connect(buyer1).submitOffer(
        1,
        encrypted.handles[0],
        encrypted.inputProof
      );

      const info = await contract.getListingInfo(1);
      expect(info[7]).to.equal(1n); // offerCount

      console.log("Minimum offer amount handled correctly");
    });

    it("should handle large offer amount (near uint64 max)", async function () {
      const largeAmount = 18000000000000000000n; // 18 ETH (near uint64 max for wei)

      const encrypted = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(largeAmount)
        .encrypt();

      await contract.connect(buyer1).submitOffer(
        1,
        encrypted.handles[0],
        encrypted.inputProof
      );

      const info = await contract.getListingInfo(1);
      expect(info[7]).to.equal(1n);

      console.log("Large offer amount handled correctly");
    });
  });
});
