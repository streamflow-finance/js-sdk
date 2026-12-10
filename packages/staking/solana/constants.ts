import { ICluster } from "@streamflow/common";
import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";

export const FEE_PRECISION_FACTOR = 10_000;
export const FEE_PRECISION_FACTOR_BN = new BN(FEE_PRECISION_FACTOR);
export const DEFAULT_FEE = 0;
export const DEFAULT_FEE_BN = new BN(DEFAULT_FEE);
export const SCALE_PRECISION_FACTOR = 1_000_000_000;
export const SCALE_PRECISION_FACTOR_BN = new BN(SCALE_PRECISION_FACTOR);
export const REWARD_AMOUNT_DECIMALS = 9;
export const REWARD_AMOUNT_PRECISION_FACTOR = 1_000_000_000;
export const REWARD_AMOUNT_PRECISION_FACTOR_BN = new BN(REWARD_AMOUNT_PRECISION_FACTOR);
export const U64_MAX = 18446744073709551615n;
export const STAKE_ENTRY_DISCRIMINATOR = [187, 127, 9, 35, 155, 68, 86, 40];
export const STAKE_ENTRY_PREFIX = Buffer.from("stake-entry", "utf-8");
export const STAKE_POOL_PREFIX = Buffer.from("stake-pool", "utf-8");
export const STAKE_MINT_PREFIX = Buffer.from("stake-mint", "utf-8");
export const STAKE_VAULT_PREFIX = Buffer.from("stake-vault", "utf-8");
export const REWARD_POOL_PREFIX = Buffer.from("reward-pool", "utf-8");
export const REWARD_VAULT_PREFIX = Buffer.from("reward-vault", "utf-8");
export const REWARD_ENTRY_PREFIX = Buffer.from("reward-entry", "utf-8");
export const CONFIG_PREFIX = Buffer.from("config", "utf-8");
export const FEE_VALUE_PREFIX = Buffer.from("fee-value", "utf-8");
export const FUND_DELEGATE_PREFIX = Buffer.from("fund-delegate", "utf-8");
export const RENT_SPONSOR_PREFIX = Buffer.from("rent-sponsor", "utf-8");
export const STREAMFLOW_TREASURY_PUBLIC_KEY = new PublicKey("5SEpbdjFK5FxwTvfsGMXVQTD2v4M2c5tyRTxhdsPkgDw");
export const WORKER_PUBLIC_KEY = new PublicKey("wdrwhnCv4pzW8beKsbPa4S2UDZrXenjg16KJdKSpb5u");

export const ANCHOR_DISCRIMINATOR_OFFSET = 8;
export const STAKE_ENTRY_STAKE_POOL_OFFSET = ANCHOR_DISCRIMINATOR_OFFSET + 4;
export const STAKE_ENTRY_PAYER_OFFSET = STAKE_ENTRY_STAKE_POOL_OFFSET + 32;
export const STAKE_ENTRY_OWNER_OFFSET = STAKE_ENTRY_PAYER_OFFSET + 32;
export const STAKE_ENTRY_BYTE_OFFSETS = {
  payer: STAKE_ENTRY_PAYER_OFFSET,
  authority: STAKE_ENTRY_OWNER_OFFSET,
  stakePool: STAKE_ENTRY_STAKE_POOL_OFFSET,
} as const;

export const STAKE_POOL_MINT_OFFSET = ANCHOR_DISCRIMINATOR_OFFSET + 2;
export const STAKE_POOL_CREATOR_OFFSET = STAKE_POOL_MINT_OFFSET + 32;
export const STAKE_POOL_BYTE_OFFSETS = {
  mint: STAKE_POOL_MINT_OFFSET,
  creator: STAKE_POOL_CREATOR_OFFSET,
} as const;

export const REWARD_POOL_STAKE_POOL_OFFSET = ANCHOR_DISCRIMINATOR_OFFSET + 2;
export const REWARD_POOL_MINT_OFFSET = REWARD_POOL_STAKE_POOL_OFFSET + 32;
export const REWARD_POOL_BYTE_OFFSETS = {
  stakePool: REWARD_POOL_STAKE_POOL_OFFSET,
  mint: REWARD_POOL_MINT_OFFSET,
} as const;

export const REWARD_ENTRY_REWARD_POOL_OFFSET = ANCHOR_DISCRIMINATOR_OFFSET;
export const REWARD_ENTRY_STAKE_ENTRY_OFFSET = REWARD_ENTRY_REWARD_POOL_OFFSET + 32;
export const REWARD_ENTRY_BYTE_OFFSETS = {
  stakeEntry: REWARD_ENTRY_STAKE_ENTRY_OFFSET,
  rewardPool: REWARD_ENTRY_REWARD_POOL_OFFSET,
} as const;

export const STAKE_POOL_PROGRAM_ID: Record<ICluster, string> = {
  [ICluster.Mainnet]: "STAKEvGqQTtzJZH6BWDcbpzXXn2BBerPAgQ3EGLN2GH",
  [ICluster.Devnet]: "STAKEvGqQTtzJZH6BWDcbpzXXn2BBerPAgQ3EGLN2GH",
  [ICluster.Testnet]: "STAKEvGqQTtzJZH6BWDcbpzXXn2BBerPAgQ3EGLN2GH",
  [ICluster.Local]: "STAKEvGqQTtzJZH6BWDcbpzXXn2BBerPAgQ3EGLN2GH",
};
export const REWARD_POOL_PROGRAM_ID: Record<ICluster, string> = {
  [ICluster.Mainnet]: "RWRDdfRbi3339VgKxTAXg4cjyniF7cbhNbMxZWiSKmj",
  [ICluster.Devnet]: "RWRDdfRbi3339VgKxTAXg4cjyniF7cbhNbMxZWiSKmj",
  [ICluster.Testnet]: "RWRDdfRbi3339VgKxTAXg4cjyniF7cbhNbMxZWiSKmj",
  [ICluster.Local]: "RWRDdfRbi3339VgKxTAXg4cjyniF7cbhNbMxZWiSKmj",
};
export const REWARD_POOL_DYNAMIC_PROGRAM_ID: Record<ICluster, string> = {
  [ICluster.Mainnet]: "RWRDyfZa6Rk9UYi85yjYYfGmoUqffLqjo6vZdFawEez",
  [ICluster.Devnet]: "RWRDyfZa6Rk9UYi85yjYYfGmoUqffLqjo6vZdFawEez",
  [ICluster.Testnet]: "RWRDyfZa6Rk9UYi85yjYYfGmoUqffLqjo6vZdFawEez",
  [ICluster.Local]: "RWRDyfZa6Rk9UYi85yjYYfGmoUqffLqjo6vZdFawEez",
};
export const FEE_PROGRAM_ID: Record<ICluster, string> = {
  [ICluster.Mainnet]: "FEELzfBhsWXTNJX53zZcDVfRNoFYZQ6cZA3jLiGVL16V",
  [ICluster.Devnet]: "FEELzfBhsWXTNJX53zZcDVfRNoFYZQ6cZA3jLiGVL16V",
  [ICluster.Testnet]: "FEELzfBhsWXTNJX53zZcDVfRNoFYZQ6cZA3jLiGVL16V",
  [ICluster.Local]: "FEELzfBhsWXTNJX53zZcDVfRNoFYZQ6cZA3jLiGVL16V",
};
