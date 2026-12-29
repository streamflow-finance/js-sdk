import type { PublicKey } from "@solana/web3.js";

import { getBN } from "@streamflow/common";
import {
  type SolanaStakingClient,
  deriveRewardPoolPDA,
  deriveRewardVaultPDA,
  deriveStakeEntryPDA,
  deriveStakeMintPDA,
  deriveStakePoolPDA,
  deriveStakeVaultPDA,
} from "@streamflow/staking";

import type { OfflineAccounts } from "./offline.js";

export interface StakingFixtureParams {
  client: SolanaStakingClient;
  authority: PublicKey;
  stakePoolMint: PublicKey;
  rewardMint: PublicKey;
  stakePoolNonce: number;
  depositNonce: number;
}

export interface StakingFixtureResult {
  stakePool: PublicKey;
  rewardPool: PublicKey;
  stakeEntry: PublicKey;
  accounts: OfflineAccounts;
}

export async function createStakingFixtures({
  client,
  authority,
  stakePoolMint,
  rewardMint,
  stakePoolNonce,
  depositNonce,
}: StakingFixtureParams): Promise<StakingFixtureResult> {
  const stakePoolProgramId = client.programs.stakePoolProgram.programId;
  const rewardPoolProgramId = client.programs.rewardPoolProgram.programId;
  const stakePool = deriveStakePoolPDA(stakePoolProgramId, stakePoolMint, authority, stakePoolNonce);
  const rewardPool = deriveRewardPoolPDA(rewardPoolProgramId, stakePool, rewardMint, 0);
  const stakeEntry = deriveStakeEntryPDA(stakePoolProgramId, stakePool, authority, depositNonce);
  const stakeMint = deriveStakeMintPDA(stakePoolProgramId, stakePool);
  const vault = deriveStakeVaultPDA(stakePoolProgramId, stakePool);
  const rewardVault = deriveRewardVaultPDA(rewardPoolProgramId, rewardPool);

  const stakePoolData = await client.programs.stakePoolProgram.coder.accounts.encode("stakePool", {
    bump: 255,
    nonce: stakePoolNonce,
    mint: stakePoolMint,
    creator: authority,
    authority,
    minWeight: getBN(1, 0),
    maxWeight: getBN(100, 0),
    minDuration: getBN(86_400, 0),
    maxDuration: getBN(365 * 86_400, 0),
    permissionless: false,
    vault,
    stakeMint,
    totalStake: getBN(0, 0),
    totalEffectiveStake: getBN(0, 0),
    freezeStakeMint: false,
    unstakePeriod: getBN(0, 0),
    isTotalStakeCapped: false,
    remainingTotalStake: getBN(0, 0),
    expiryTs: getBN(0, 0),
    autoUnstake: false,
    buffer: Array(37).fill(0),
  });
  const stakeEntryData = await client.programs.stakePoolProgram.coder.accounts.encode("stakeEntry", {
    nonce: depositNonce,
    stakePool,
    payer: authority,
    authority,
    amount: getBN(100, 6),
    duration: getBN(86_400, 0),
    effectiveAmount: getBN(100, 6),
    createdTs: getBN(1, 0),
    closedTs: getBN(0, 0),
    priorTotalEffectiveStake: getBN(0, 0),
    unstakeTs: getBN(0, 0),
    isSponsored: false,
    autoUnstake: false,
    buffer: Array(38).fill(0),
  });
  const rewardPoolData = await client.programs.rewardPoolProgram.coder.accounts.encode("rewardPool", {
    bump: 255,
    nonce: 0,
    stakePool,
    mint: rewardMint,
    creator: authority,
    authority,
    rewardAmount: getBN(1, 0),
    rewardPeriod: getBN(86_400, 0),
    permissionless: false,
    lastRewardAmount: getBN(1, 0),
    lastRewardPeriod: getBN(86_400, 0),
    lastAmountUpdateTs: getBN(1, 0),
    lastPeriodUpdateTs: getBN(1, 0),
    vault: rewardVault,
    fundedAmount: getBN(0, 0),
    claimedAmount: getBN(0, 0),
    createdTs: getBN(1, 0),
    lastClaimPeriod: getBN(0, 0),
    clawedBackTs: getBN(0, 0),
    buffer: Array(40).fill(0),
  });

  return {
    stakePool,
    rewardPool,
    stakeEntry,
    accounts: {
      [stakePool.toBase58()]: {
        data: stakePoolData,
        executable: false,
        lamports: 1_000_000,
        owner: stakePoolProgramId,
        rentEpoch: 0,
      },
      [stakeEntry.toBase58()]: {
        data: stakeEntryData,
        executable: false,
        lamports: 1_000_000,
        owner: stakePoolProgramId,
        rentEpoch: 0,
      },
      [rewardPool.toBase58()]: {
        data: rewardPoolData,
        executable: false,
        lamports: 1_000_000,
        owner: rewardPoolProgramId,
        rentEpoch: 0,
      },
    },
  };
}
