const { expect } = require("chai");
const { ethers, fhevm } = require("hardhat");

describe("CloakedEnergyExchange - Finalization & Lifecycle Tests", function () {
  let contract;
  let owner, supplier, buyer1, buyer2, buyer3;

  const SHORT_DURATION = 1 * 24 * 60 * 60; // 1 day for faster testing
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

    console.log(`Contract deployed at: ${await contract.getAddress()}`);
  });

  async function createListingWithOffers() {
    // Create listing
    await contract.connect(supplier).createListingPlaintext(
      "Auction Item",
      "Item for finalization testing",
      "QmFinalizeHash",
      SHORT_DURATION,
      MIN_PRICE
    );

    // Submit offers from multiple buyers
    const amounts = [
      150000000000000000n, // 0.15 ETH
      250000000000000000n, // 0.25 ETH (highest)
      200000000000000000n  // 0.20 ETH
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

    return { listingId: 1, highestBidder: buyer2, highestAmount: amounts[1] };
  }

  describe("Finalize Listing", function () {
    it("should finalize listing after expiration", async function () {
      await createListingWithOffers();

      // Advance time past listing end
      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      const tx = await contract.connect(supplier).finalizeListing(1);
      const receipt = await tx.wait();
      expect(receipt.status).to.equal(1);

      // Verify listing status changed
      const info = await contract.getListingInfo(1);
      expect(info.status).to.equal(1n); // Finalized

      console.log("Listing finalized successfully after expiration");
    });

    it("should emit ListingFinalized event", async function () {
      await createListingWithOffers();

      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      const tx = await contract.connect(supplier).finalizeListing(1);
      const receipt = await tx.wait();

      const event = receipt.logs.find(log => {
        try {
          const decoded = contract.interface.parseLog(log);
          return decoded.name === 'ListingFinalized';
        } catch {
          return false;
        }
      });

      expect(event).to.not.be.undefined;
      const decoded = contract.interface.parseLog(event);
      expect(decoded.args.listingId).to.equal(1n);

      console.log("ListingFinalized event emitted correctly");
    });

    it("should reject finalization before expiration", async function () {
      await createListingWithOffers();

      await expect(
        contract.connect(supplier).finalizeListing(1)
      ).to.be.revertedWith("listing not closed");

      console.log("Early finalization correctly rejected");
    });

    it("should only allow supplier to finalize", async function () {
      await createListingWithOffers();

      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      await expect(
        contract.connect(buyer1).finalizeListing(1)
      ).to.be.revertedWith("not supplier");

      console.log("Non-supplier finalization correctly rejected");
    });

    it("should reject double finalization", async function () {
      await createListingWithOffers();

      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      await contract.connect(supplier).finalizeListing(1);

      await expect(
        contract.connect(supplier).finalizeListing(1)
      ).to.be.revertedWith("already finalized");

      console.log("Double finalization correctly rejected");
    });
  });

  describe("Cancel Listing", function () {
    it("should allow supplier to cancel active listing", async function () {
      await contract.connect(supplier).createListingPlaintext(
        "Cancellable Item",
        "Item to be cancelled",
        "QmCancelHash",
        SHORT_DURATION,
        MIN_PRICE
      );

      const tx = await contract.connect(supplier).cancelListing(1);
      const receipt = await tx.wait();
      expect(receipt.status).to.equal(1);

      const info = await contract.getListingInfo(1);
      expect(info.status).to.equal(2n); // Cancelled

      console.log("Listing cancelled successfully");
    });

    it("should emit ListingCancelled event", async function () {
      await contract.connect(supplier).createListingPlaintext(
        "Cancel Event Test",
        "Testing cancel event",
        "QmCancelEventHash",
        SHORT_DURATION,
        MIN_PRICE
      );

      const tx = await contract.connect(supplier).cancelListing(1);
      const receipt = await tx.wait();

      const event = receipt.logs.find(log => {
        try {
          const decoded = contract.interface.parseLog(log);
          return decoded.name === 'ListingCancelled';
        } catch {
          return false;
        }
      });

      expect(event).to.not.be.undefined;
      const decoded = contract.interface.parseLog(event);
      expect(decoded.args.listingId).to.equal(1n);

      console.log("ListingCancelled event emitted correctly");
    });

    it("should only allow supplier to cancel", async function () {
      await contract.connect(supplier).createListingPlaintext(
        "Not Your Listing",
        "Only supplier can cancel",
        "QmNotYoursHash",
        SHORT_DURATION,
        MIN_PRICE
      );

      await expect(
        contract.connect(buyer1).cancelListing(1)
      ).to.be.revertedWith("not supplier");

      console.log("Non-supplier cancellation correctly rejected");
    });

    it("should reject cancelling finalized listing", async function () {
      await createListingWithOffers();

      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      await contract.connect(supplier).finalizeListing(1);

      await expect(
        contract.connect(supplier).cancelListing(1)
      ).to.be.revertedWith("cannot cancel");

      console.log("Cancelling finalized listing correctly rejected");
    });
  });

  describe("Withdraw Offer", function () {
    beforeEach(async function () {
      await contract.connect(supplier).createListingPlaintext(
        "Withdraw Test Item",
        "Item for withdrawal testing",
        "QmWithdrawHash",
        SHORT_DURATION,
        MIN_PRICE
      );

      // buyer1 submits lower offer
      const encrypted1 = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer1.address)
        .add64(150000000000000000n) // 0.15 ETH - not the winner
        .encrypt();

      await contract.connect(buyer1).submitOffer(
        1,
        encrypted1.handles[0],
        encrypted1.inputProof
      );

      // buyer2 submits higher offer (winner)
      const encrypted2 = await fhevm
        .createEncryptedInput(await contract.getAddress(), buyer2.address)
        .add64(300000000000000000n) // 0.3 ETH - winner
        .encrypt();

      await contract.connect(buyer2).submitOffer(
        1,
        encrypted2.handles[0],
        encrypted2.inputProof
      );

      // Wait for auction to end and finalize
      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);
      await contract.connect(supplier).finalizeListing(1);
    });

    it("should allow non-winning buyer to withdraw their offer", async function () {
      // buyer1 (non-winner) withdraws
      const tx = await contract.connect(buyer1).withdrawOffer(1);
      const receipt = await tx.wait();
      expect(receipt.status).to.equal(1);

      const offerInfo = await contract.getOfferInfo(1);
      expect(offerInfo.isWithdrawn).to.equal(true);

      console.log("Offer withdrawn successfully");
    });

    it("should emit OfferWithdrawn event", async function () {
      const tx = await contract.connect(buyer1).withdrawOffer(1);
      const receipt = await tx.wait();

      const event = receipt.logs.find(log => {
        try {
          const decoded = contract.interface.parseLog(log);
          return decoded.name === 'OfferWithdrawn';
        } catch {
          return false;
        }
      });

      expect(event).to.not.be.undefined;
      const decoded = contract.interface.parseLog(event);
      expect(decoded.args.offerId).to.equal(1n);
      expect(decoded.args.buyer).to.equal(buyer1.address);

      console.log("OfferWithdrawn event emitted correctly");
    });

    it("should only allow offer owner to withdraw", async function () {
      await expect(
        contract.connect(buyer3).withdrawOffer(1)
      ).to.be.revertedWith("not your offer");

      console.log("Non-owner withdrawal correctly rejected");
    });

    it("should reject double withdrawal", async function () {
      await contract.connect(buyer1).withdrawOffer(1);

      await expect(
        contract.connect(buyer1).withdrawOffer(1)
      ).to.be.revertedWith("already withdrawn");

      console.log("Double withdrawal correctly rejected");
    });
  });

  describe("Complete Listing", function () {
    it("should complete listing after finalization", async function () {
      await createListingWithOffers();

      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      await contract.connect(supplier).finalizeListing(1);

      const tx = await contract.connect(supplier).completeListing(1);
      const receipt = await tx.wait();
      expect(receipt.status).to.equal(1);

      const info = await contract.getListingInfo(1);
      // Listing should be completed (check isCompleted flag or status)

      console.log("Listing completed successfully");
    });

    it("should emit ListingCompleted event", async function () {
      await createListingWithOffers();

      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      await contract.connect(supplier).finalizeListing(1);

      const tx = await contract.connect(supplier).completeListing(1);
      const receipt = await tx.wait();

      const event = receipt.logs.find(log => {
        try {
          const decoded = contract.interface.parseLog(log);
          return decoded.name === 'ListingCompleted';
        } catch {
          return false;
        }
      });

      expect(event).to.not.be.undefined;
      console.log("ListingCompleted event emitted correctly");
    });
  });

  describe("Full Auction Lifecycle", function () {
    it("should complete full auction lifecycle: create -> offer -> finalize -> complete", async function () {
      console.log("Testing full auction lifecycle...");

      // Step 1: Create listing
      await contract.connect(supplier).createListingPlaintext(
        "Full Lifecycle NFT",
        "Testing complete auction flow",
        "QmLifecycleHash",
        SHORT_DURATION,
        MIN_PRICE
      );
      console.log("Step 1: Listing created");

      // Step 2: Submit encrypted offers
      const buyers = [buyer1, buyer2, buyer3];
      const amounts = [
        120000000000000000n,
        280000000000000000n, // Winner
        200000000000000000n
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
      console.log("Step 2: Encrypted offers submitted");

      // Step 3: Verify offers recorded
      const infoBeforeFinalize = await contract.getListingInfo(1);
      expect(infoBeforeFinalize[7]).to.equal(3n); // 3 offers
      expect(infoBeforeFinalize.hasTopBid).to.equal(true);
      console.log("Step 3: Offers verified");

      // Step 4: Wait for auction to end
      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);
      console.log("Step 4: Auction time elapsed");

      // Step 5: Finalize listing
      await contract.connect(supplier).finalizeListing(1);
      const infoAfterFinalize = await contract.getListingInfo(1);
      expect(infoAfterFinalize.status).to.equal(1n); // Finalized
      console.log("Step 5: Listing finalized");

      // Step 6: Complete listing
      await contract.connect(supplier).completeListing(1);
      console.log("Step 6: Listing completed");

      console.log("Full auction lifecycle completed successfully!");
    });

    it("should handle auction with no offers", async function () {
      console.log("Testing auction with no offers...");

      // Create listing
      await contract.connect(supplier).createListingPlaintext(
        "No Offers NFT",
        "Auction with no bids",
        "QmNoOffersHash",
        SHORT_DURATION,
        MIN_PRICE
      );

      // Wait for auction to end
      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);

      // Finalize - should succeed even with no offers
      await contract.connect(supplier).finalizeListing(1);

      const info = await contract.getListingInfo(1);
      expect(info.status).to.equal(1n); // Finalized
      expect(info[7]).to.equal(0n); // 0 offers
      expect(info.hasTopBid).to.equal(false); // No top bid

      console.log("Auction with no offers handled correctly");
    });
  });

  describe("FHE State Verification", function () {
    it("should preserve encrypted state across multiple operations", async function () {
      await createListingWithOffers();

      // Get encrypted handles before finalization
      const handle1 = await contract.getOfferAmountHandle(1);
      const handle2 = await contract.getOfferAmountHandle(2);
      const handle3 = await contract.getOfferAmountHandle(3);

      expect(handle1).to.not.equal("0x" + "0".repeat(64));
      expect(handle2).to.not.equal("0x" + "0".repeat(64));
      expect(handle3).to.not.equal("0x" + "0".repeat(64));

      // Finalize
      await ethers.provider.send("evm_increaseTime", [SHORT_DURATION + 1]);
      await ethers.provider.send("evm_mine", []);
      await contract.connect(supplier).finalizeListing(1);

      // Encrypted handles should still be valid
      const handleAfter1 = await contract.getOfferAmountHandle(1);
      const handleAfter2 = await contract.getOfferAmountHandle(2);
      const handleAfter3 = await contract.getOfferAmountHandle(3);

      expect(handleAfter1).to.equal(handle1);
      expect(handleAfter2).to.equal(handle2);
      expect(handleAfter3).to.equal(handle3);

      console.log("Encrypted state preserved across operations");
    });

    it("should track top offer handle correctly", async function () {
      await createListingWithOffers();

      const topOfferHandle = await contract.getTopOfferHandle(1);
      expect(topOfferHandle).to.not.equal("0x" + "0".repeat(64));

      console.log("Top offer handle tracked correctly");
    });
  });
});
