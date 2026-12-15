import type { AccountsCoder, AnchorError, Idl, IdlAccounts, ProgramAccount, ProgramError } from "@coral-xyz/anchor";
import { Program, parseIdlErrors, translateError } from "@coral-xyz/anchor";
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  type Commitment,
  Connection,
  type ConnectionConfig,
  PublicKey,
  SystemProgram,
  type TransactionInstruction,
} from "@solana/web3.js";
import { ContractError, ICluster, type ITransactionResult, invariant } from "@streamflow/common";
import {
  buildSendThrottler,
  checkOrCreateAtaBatch,
  createAndEstimateTransaction,
  getFilters,
  pk,
  prepareBaseInstructions,
  prepareTransaction,
  prepareWrappedAccount,
  signAndExecuteTransaction,
  unwrapExecutionParams,
} from "@streamflow/common";
import type PQueue from "p-queue";
import BN from "bn.js";

import {
  REWARD_ENTRY_BYTE_OFFSETS,
  REWARD_POOL_BYTE_OFFSETS,
  REWARD_POOL_DYNAMIC_PROGRAM_ID,
  REWARD_POOL_PROGRAM_ID,
  STAKE_ENTRY_BYTE_OFFSETS,
  STAKE_POOL_BYTE_OFFSETS,
  STAKE_POOL_PROGRAM_ID,
  STREAMFLOW_TREASURY_PUBLIC_KEY,
} from "./constants.js";
import { type FeeManager as FeeManagerProgramType } from "./descriptor/fee_manager.js";
import GovernorIDL from "./descriptor/idl/governor.json";
import FeeManagerIDL from "./descriptor/idl/fee_manager.json";
import RewardPoolIDL from "./descriptor/idl/reward_pool.json";
import RewardPoolDynamicIDL from "./descriptor/idl/reward_pool_dynamic.json";
import StakePoolIDL from "./descriptor/idl/stake_pool.json";
import { type Governor as GovernorProgramType } from "./descriptor/governor.js";
import { type RewardPool as RewardPoolProgramType } from "./descriptor/reward_pool.js";
import { type RewardPoolDynamic as RewardPoolDynamicProgramType } from "./descriptor/reward_pool_dynamic.js";
import { type StakePool as StakePoolProgramType } from "./descriptor/stake_pool.js";
import {
  deriveConfigPDA,
  deriveFeeValuePDA,
  deriveFundDelegatePDA,
  deriveRentSponsorPDA,
  deriveRewardPoolPDA,
  deriveRewardVaultPDA,
  deriveStakeEntryPDA,
  deriveStakeMintPDA,
  deriveStakePoolPDA,
  deriveStakeVaultPDA,
} from "./lib/derive-accounts.js";
import type {
  ClaimRewardPoolArgs,
  ClawbackRewardPoolArgs,
  CloseRewardEntryArgs,
  CloseStakeEntryArgs,
  CreateDynamicRewardPoolArgs,
  CreateFundDelegateArgs,
  CreateFundDelegatePrepareResult,
  CreateFundDelegateResult,
  CreateRewardEntryArgs,
  CreateRewardPoolArgs,
  CreateStakePoolArgs,
  DefaultFeeValueConfig,
  FeeValue,
  FundPoolArgs,
  IInteractExt,
  IInteractWithAurhorityExt,
  RewardEntry,
  RewardPool,
  SeedStakeArgs,
  StakeAndCreateEntriesArgs,
  StakeArgs,
  StakeEntry,
  StakePool,
  UnstakeAndClaimArgs,
  UnstakeAndCloseArgs,
  UnstakeArgs,
  UpdateRewardPoolArgs,
} from "./types.js";

interface Programs {
  stakePoolProgram: Program<StakePoolProgramType>;
  rewardPoolProgram: Program<RewardPoolProgramType>;
  rewardPoolDynamicProgram: Program<RewardPoolDynamicProgramType>;
  feeManagerProgram: Program<FeeManagerProgramType>;
  governor: Program<GovernorProgramType>;
}

type CreationResult = ITransactionResult & { metadataId: PublicKey };

interface IInitOptions {
  clusterUrl: string;
  cluster?: ICluster;
  commitment?: Commitment | ConnectionConfig;
  programIds?: {
    stakePool?: string;
    rewardPool?: string;
    rewardPoolDynamic?: string;
    feeManager?: string;
    governor?: string;
  };
  sendRate?: number;
  sendThrottler?: PQueue;
}

export class SolanaStakingClient {
  connection: Connection;

  private readonly cluster: ICluster;

  private readonly commitment: Commitment | ConnectionConfig;

  private readonly sendThrottler: PQueue;

  public readonly programs: Programs;

  constructor({
    clusterUrl,
    cluster = ICluster.Mainnet,
    commitment = "confirmed",
    programIds,
    sendRate = 1,
    sendThrottler,
  }: IInitOptions) {
    this.cluster = cluster;
    this.commitment = commitment;
    this.connection = new Connection(clusterUrl, this.commitment);
    this.sendThrottler = sendThrottler ?? buildSendThrottler(sendRate);
    const stakePoolIdl = {
      ...StakePoolIDL,
      address: programIds?.stakePool ?? STAKE_POOL_PROGRAM_ID[cluster] ?? StakePoolIDL.address,
    } as StakePoolProgramType;
    const rewardPoolIdl = {
      ...RewardPoolIDL,
      address: programIds?.rewardPool ?? REWARD_POOL_PROGRAM_ID[cluster] ?? RewardPoolIDL.address,
    } as RewardPoolProgramType;
    const rewardPoolDynamicIdl = {
      ...RewardPoolDynamicIDL,
      address: programIds?.rewardPool ?? REWARD_POOL_DYNAMIC_PROGRAM_ID[cluster] ?? RewardPoolDynamicIDL.address,
    } as RewardPoolDynamicProgramType;
    const feeManagerIdl = {
      ...FeeManagerIDL,
      address: programIds?.feeManager ?? FeeManagerIDL.address,
    } as FeeManagerProgramType;
    const governorIdl = {
      ...GovernorIDL,
      address: programIds?.governor ?? GovernorIDL.address,
    };
    this.programs = {
      stakePoolProgram: new Program(stakePoolIdl, {
        connection: this.connection,
      }) as Program<StakePoolProgramType>,
      rewardPoolProgram: new Program(rewardPoolIdl, {
        connection: this.connection,
      }) as Program<RewardPoolProgramType>,
      rewardPoolDynamicProgram: new Program(rewardPoolDynamicIdl, {
        connection: this.connection,
      }) as Program<RewardPoolDynamicProgramType>,
      feeManagerProgram: new Program(feeManagerIdl, {
        connection: this.connection,
      }) as Program<FeeManagerProgramType>,
      governor: new Program(governorIdl, {
        connection: this.connection,
      }) as Program<GovernorProgramType>,
    };
  }

  getCurrentProgramId(programKey: keyof Programs): PublicKey {
    const program = this.programs[programKey];
    invariant(program, `Program ${programKey} is not found`);
    return program.programId;
  }

  getCommitment(): Commitment | undefined {
    return typeof this.commitment == "string" ? this.commitment : this.commitment.commitment;
  }

  async getStakePool(id: string | PublicKey): Promise<StakePool> {
    const { stakePoolProgram } = this.programs;
    return stakePoolProgram.account.stakePool.fetch(id);
  }

  async searchStakePools(
    criteria: Partial<Pick<StakePool, keyof typeof STAKE_POOL_BYTE_OFFSETS>> = {},
  ): Promise<ProgramAccount<StakePool>[]> {
    const { stakePoolProgram } = this.programs;
    return stakePoolProgram.account.stakePool.all(getFilters(criteria, STAKE_POOL_BYTE_OFFSETS));
  }

  async getStakeEntry(id: string | PublicKey): Promise<StakeEntry | null> {
    const { stakePoolProgram } = this.programs;
    return stakePoolProgram.account.stakeEntry.fetch(id);
  }

  async searchStakeEntries(
    criteria: Partial<Pick<StakeEntry, keyof typeof STAKE_ENTRY_BYTE_OFFSETS>> = {},
  ): Promise<ProgramAccount<StakeEntry>[]> {
    const { stakePoolProgram } = this.programs;
    return stakePoolProgram.account.stakeEntry.all(getFilters(criteria, STAKE_ENTRY_BYTE_OFFSETS));
  }

  async searchRewardPools(
    criteria: Partial<Pick<RewardPool, "stakePool" | "mint">> = {},
  ): Promise<ProgramAccount<RewardPool>[]> {
    const { rewardPoolProgram } = this.programs;
    return rewardPoolProgram.account.rewardPool.all(getFilters(criteria, REWARD_POOL_BYTE_OFFSETS));
  }

  async searchRewardEntries(
    criteria: Partial<Pick<RewardEntry, keyof typeof REWARD_ENTRY_BYTE_OFFSETS>>,
  ): Promise<ProgramAccount<RewardEntry>[]> {
    const { rewardPoolProgram } = this.programs;
    return rewardPoolProgram.account.rewardEntry.all(getFilters(criteria, REWARD_ENTRY_BYTE_OFFSETS));
  }

  async getFee(target: string | PublicKey): Promise<FeeValue | DefaultFeeValueConfig> {
    const perTargetFee = await this.getFeeValueIfExists(target);
    if (perTargetFee) {
      return perTargetFee;
    }
    return this.getDefaultFeeValue();
  }

  getDefaultFeeValue(): Promise<DefaultFeeValueConfig> {
    const { feeManagerProgram } = this.programs;
    const feeValueKey = deriveConfigPDA(feeManagerProgram.programId);
    return feeManagerProgram.account.config.fetch(feeValueKey);
  }

  getFeeValueIfExists(target: string | PublicKey): Promise<FeeValue | null> {
    const { feeManagerProgram } = this.programs;
    const feeValueKey = deriveFeeValuePDA(feeManagerProgram.programId, new PublicKey(target));
    return feeManagerProgram.account.feeValue.fetchNullable(feeValueKey);
  }

  async createStakePool(data: CreateStakePoolArgs, extParams: IInteractExt): Promise<CreationResult> {
    const { ixs, publicKey } = await this.prepareCreateStakePoolInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
      metadataId: publicKey,
    };
  }

  /**
   * Builds the `create_pool` or `create_pool_v2` instruction and returns `{ ixs, publicKey }` for the derived
   * stake pool PDA. `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program; pass the mint owner for Token-2022 mints.
   */
  async prepareCreateStakePoolInstructions(
    {
      maxWeight,
      maxDuration,
      minDuration,
      mint,
      permissionless = false,
      freezeStakeMint = null,
      unstakePeriod = null,
      maxTotalStakeCumulative,
      expiryTs,
      autoUnstake,
      nonce,
      tokenProgramId = TOKEN_PROGRAM_ID,
    }: CreateStakePoolArgs,
    extParams: IInteractExt,
  ) {
    const { stakePoolProgram } = this.programs;
    const creator = extParams.invoker.publicKey;
    const v2ParamsSet = maxTotalStakeCumulative !== undefined || expiryTs !== undefined || autoUnstake !== undefined;
    invariant(creator, "Undefined invoker publicKey");
    const createInstruction = await (
      v2ParamsSet
        ? stakePoolProgram.methods.createPoolV2(
            nonce,
            maxWeight,
            minDuration,
            maxDuration,
            permissionless,
            freezeStakeMint ?? false,
            unstakePeriod ?? new BN(0),
            maxTotalStakeCumulative ?? new BN(0),
            expiryTs ?? new BN(0),
            autoUnstake ?? false,
          )
        : stakePoolProgram.methods.createPool(
            nonce,
            maxWeight,
            minDuration,
            maxDuration,
            permissionless,
            freezeStakeMint,
            unstakePeriod,
          )
    )
      .accounts({
        creator,
        mint,
        tokenProgram: tokenProgramId,
      })
      .instruction();

    const stakePoolPDA = deriveStakePoolPDA(stakePoolProgram.programId, pk(mint), creator, nonce);

    return { ixs: [createInstruction], publicKey: stakePoolPDA };
  }

  async stake(data: StakeArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareStakeInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Stake into a Pool and creates Reward Entries to track rewards.
   *
   * Resulting transaction may bee too large for execution if there are too many reward pools.
   *
   * @param data - enriched stake params with an array of reward pools
   * @param extParams - parameter required for transaction execution
   */
  async stakeAndCreateEntries(data: StakeAndCreateEntriesArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareStakeAndCreateEntriesInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the stake instruction plus one reward entry instruction per reward pool and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program; pass the mint owner for Token-2022 mints.
   */
  async prepareStakeAndCreateEntriesInstructions(
    data: StakeAndCreateEntriesArgs,
    extParams: IInteractWithAurhorityExt,
  ): Promise<{
    ixs: TransactionInstruction[];
  }> {
    const ixs = await Promise.all([
      this.prepareStakeInstructions(data, extParams).then(({ ixs }) => ixs),
      ...data.rewardPools.map((params) =>
        this.prepareCreateRewardEntryInstructions(
          {
            stakePool: data.stakePool,
            stakePoolMint: data.stakePoolMint,
            depositNonce: data.nonce,
            rewardPoolNonce: params.nonce,
            rewardMint: params.mint,
            tokenProgramId: params.tokenProgramId,
            rewardPoolType: params.rewardPoolType,
          },
          extParams,
        ).then(({ ixs }) => ixs),
      ),
    ]).then((ixs) => ixs.flat());

    return { ixs };
  }

  /**
   * Builds the `stake` instruction for the invoker or `extParams.authority` and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program. Pass the mint owner for Token-2022 mints.
   */
  async prepareStakeInstructions(
    { nonce, amount, duration, stakePool, stakePoolMint, tokenProgramId = TOKEN_PROGRAM_ID }: StakeArgs,
    extParams: IInteractWithAurhorityExt,
  ): Promise<{
    ixs: TransactionInstruction[];
  }> {
    const { stakePoolProgram } = this.programs;
    const invoker = extParams.invoker.publicKey;
    invariant(invoker, "Undefined invoker publicKey");
    const staker = extParams.authority ?? invoker;
    const poolMintAccountKey = getAssociatedTokenAddressSync(pk(stakePoolMint), staker, true, pk(tokenProgramId));
    const instruction = await stakePoolProgram.methods
      .stake(nonce, amount, duration)
      .accounts({
        stakePool: stakePool,
        tokenProgram: tokenProgramId,
        from: poolMintAccountKey,
        authority: staker,
        payer: invoker,
      })
      .instruction();

    return { ixs: [instruction] };
  }

  /**
   * Builds a stake instruction from derived PDAs and explicit accounts instead of resolving
   * them from the stake pool account. Use it when the stake pool does not exist on-chain yet,
   * e.g. a seed stake created in the same batch as the pool. Reads the invoker public key from `extParams`
   * and never signs or sends. `tokenProgramId` defaults to the SPL Token program; pass the mint owner
   * for Token-2022 mints.
   */
  async prepareSeedStakeInstructions(
    {
      stakePool,
      stakePoolMint,
      nonce,
      amount,
      duration,
      tokenProgramId = TOKEN_PROGRAM_ID,
      isNative = false,
    }: SeedStakeArgs,
    extParams: IInteractExt,
  ): Promise<{
    ixs: TransactionInstruction[];
  }> {
    const { stakePoolProgram } = this.programs;
    const authority = extParams.invoker.publicKey;
    invariant(authority, "Undefined invoker publicKey");
    const stakePoolPk = pk(stakePool);
    const stakePoolMintPk = pk(stakePoolMint);
    const tokenProgramPk = pk(tokenProgramId);
    const stakeMint = deriveStakeMintPDA(stakePoolProgram.programId, stakePoolPk);
    const ixs = await checkOrCreateAtaBatch(
      this.connection,
      [authority],
      stakePoolMintPk,
      extParams.invoker,
      tokenProgramPk,
    );
    ixs.push(
      ...(await checkOrCreateAtaBatch(this.connection, [authority], stakeMint, extParams.invoker, tokenProgramPk)),
    );
    if (isNative) {
      ixs.push(...(await prepareWrappedAccount(this.connection, authority, amount)));
    }
    ixs.push(
      await stakePoolProgram.methods
        .stake(nonce, amount, duration)
        .accountsPartial({
          stakePool: stakePoolPk,
          stakeEntry: deriveStakeEntryPDA(stakePoolProgram.programId, stakePoolPk, authority, nonce),
          from: getAssociatedTokenAddressSync(stakePoolMintPk, authority, true, tokenProgramPk),
          vault: deriveStakeVaultPDA(stakePoolProgram.programId, stakePoolPk),
          to: getAssociatedTokenAddressSync(stakeMint, authority, true, tokenProgramPk),
          payer: authority,
          authority,
          mint: stakePoolMintPk,
          stakeMint,
          rentSponsor: deriveRentSponsorPDA(stakePoolProgram.programId),
          tokenProgram: tokenProgramPk,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );

    return { ixs };
  }

  async unstake(data: UnstakeArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareUnstakeInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Unstake from a pool, claiming all rewards prior to that.
   *
   * Resulting transaction may be too large for execution if there are too many reward pools.
   *
   * @param data - enriched unstake args with reward pools
   * @param extParams - parameter required for transaction execution
   */
  async unstakeAndClaim(data: UnstakeAndClaimArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareUnstakeAndClaimInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds one claim instruction per reward pool followed by the unstake instruction and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program; pass the mint owner for Token-2022 mints.
   */
  async prepareUnstakeAndClaimInstructions(
    data: UnstakeAndClaimArgs,
    extParams: IInteractExt,
  ): Promise<{
    ixs: TransactionInstruction[];
  }> {
    const ixs = await Promise.all([
      ...data.rewardPools.map((params) =>
        this.prepareClaimRewardsInstructions(
          {
            stakePool: data.stakePool,
            stakePoolMint: data.stakePoolMint,
            depositNonce: data.nonce,
            rewardPoolNonce: params.nonce,
            rewardMint: params.mint,
            tokenProgramId: params.tokenProgramId,
            rewardPoolType: params.rewardPoolType,
            governor: params.governor,
            vote: params.vote,
          },
          extParams,
        ).then(({ ixs }) => ixs),
      ),
      this.prepareUnstakeAndCloseInstructions(data, extParams).then(({ ixs }) => ixs),
    ]).then((ixs) => ixs.flat());

    return { ixs };
  }

  /**
   * Unstake from a pool, closing all related stake and reward entries.
   *
   * REWARDS WON'T be claimed - use this call only if user can't unstake with rewards claims, i.e. when reward pool is drained.
   *
   * Resulting transaction may be too large for execution if there are too many reward pools.
   *
   * @param data - enriched unstake args with reward pools
   * @param extParams - parameter required for transaction execution
   */
  async unstakeAndClose(data: UnstakeAndCloseArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareUnstakeAndCloseInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the unstake instruction with `shouldClose: true` plus one close instruction per reward pool and
   * returns `{ ixs }`. `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program; pass the mint owner for Token-2022 mints.
   */
  async prepareUnstakeAndCloseInstructions(
    data: UnstakeAndCloseArgs,
    extParams: IInteractExt,
  ): Promise<{
    ixs: TransactionInstruction[];
  }> {
    const ixs = await Promise.all([
      this.prepareUnstakeInstructions({ ...data, shouldClose: true }, extParams).then(({ ixs }) => ixs),
      ...data.rewardPools.map((params) =>
        this.prepareCloseRewardEntryInstructions(
          {
            stakePool: data.stakePool,
            stakePoolMint: data.stakePoolMint,
            depositNonce: data.nonce,
            rewardPoolNonce: params.nonce,
            rewardMint: params.mint,
            tokenProgramId: params.tokenProgramId,
            rewardPoolType: params.rewardPoolType,
          },
          extParams,
        ).then(({ ixs }) => ixs),
      ),
    ]).then((ixs) => ixs.flat());

    return { ixs };
  }

  /**
   * Builds the `unstake` instruction for the invoker's stake entry and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program. Pass the mint owner for Token-2022 mints.
   */
  async prepareUnstakeInstructions(
    { stakePool, stakePoolMint, nonce, tokenProgramId = TOKEN_PROGRAM_ID, shouldClose = false }: UnstakeArgs,
    extParams: IInteractExt,
  ): Promise<{
    ixs: TransactionInstruction[];
  }> {
    const { stakePoolProgram } = this.programs;
    const staker = extParams.invoker.publicKey;
    invariant(staker, "Undefined invoker publicKey");
    const stakeEntryKey = deriveStakeEntryPDA(stakePoolProgram.programId, pk(stakePool), staker, nonce);
    const poolMintAccountKey = getAssociatedTokenAddressSync(pk(stakePoolMint), staker, true, pk(tokenProgramId));
    const instruction = await stakePoolProgram.methods
      .unstake(shouldClose)
      .accounts({
        stakeEntry: stakeEntryKey,
        to: poolMintAccountKey,
        authority: staker,
        tokenProgram: tokenProgramId,
      })
      .instruction();

    return { ixs: [instruction] };
  }

  async closeStakeEntry(data: CloseStakeEntryArgs, extParams: IInteractExt) {
    const { ixs } = await this.prepareCloseStakeEntryInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the `close_entry` instruction for the invoker's stake entry and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   */
  async prepareCloseStakeEntryInstructions({ stakePool, nonce }: CloseStakeEntryArgs, extParams: IInteractExt) {
    const { stakePoolProgram } = this.programs;
    const staker = extParams.invoker.publicKey;
    invariant(staker, "Undefined invoker publicKey");
    const stakeEntryKey = deriveStakeEntryPDA(stakePoolProgram.programId, pk(stakePool), staker, nonce);
    const instruction = await stakePoolProgram.methods
      .closeEntry()
      .accounts({
        stakeEntry: stakeEntryKey,
        authority: staker,
      })
      .instruction();
    return { ixs: [instruction] };
  }

  async createRewardPool(data: CreateRewardPoolArgs, extParams: IInteractExt): Promise<CreationResult> {
    const { ixs, publicKey } = await this.prepareCreateRewardPoolInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
      metadataId: publicKey,
    };
  }

  /**
   * Builds the fixed `create_pool` instruction and returns `{ publicKey, ixs }` for the derived reward pool PDA.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program. Pass the mint owner for Token-2022 mints.
   */
  async prepareCreateRewardPoolInstructions(
    {
      nonce,
      rewardAmount,
      rewardPeriod,
      rewardMint,
      permissionless = false,
      stakePool,
      lastClaimPeriodOpt,
      tokenProgramId = TOKEN_PROGRAM_ID,
    }: CreateRewardPoolArgs,
    extParams: IInteractExt,
  ) {
    const { rewardPoolProgram } = this.programs;
    const creator = extParams.invoker.publicKey;
    invariant(creator, "Undefined invoker publicKey");
    const instruction = await rewardPoolProgram.methods
      .createPool(nonce, rewardAmount, rewardPeriod, permissionless, lastClaimPeriodOpt)
      .accounts({
        creator,
        stakePool,
        mint: rewardMint,
        tokenProgram: tokenProgramId,
      })
      .instruction();

    const rewardPoolKey = deriveRewardPoolPDA(rewardPoolProgram.programId, pk(stakePool), pk(rewardMint), nonce);

    return { publicKey: rewardPoolKey, ixs: [instruction] };
  }

  /**
   * Builds a dynamic `create_pool` instruction; `governor` defaults to none. `extParams` is only read for
   * the invoker public key; nothing is signed or sent. `tokenProgramId` defaults to the SPL Token program.
   * Pass the mint owner for Token-2022 mints.
   */
  async prepareCreateDynamicRewardPoolInstructions(
    {
      stakePool,
      rewardMint,
      nonce,
      permissionless = false,
      claimPeriod = new BN(0),
      claimStartTs = new BN(0),
      governor,
      tokenProgramId = TOKEN_PROGRAM_ID,
    }: CreateDynamicRewardPoolArgs,
    extParams: IInteractExt,
  ) {
    const { rewardPoolDynamicProgram } = this.programs;
    const creator = extParams.invoker.publicKey;
    invariant(creator, "Undefined invoker publicKey");
    const instruction = await rewardPoolDynamicProgram.methods
      .createPool(nonce, permissionless, claimPeriod, claimStartTs)
      .accountsPartial({
        creator,
        stakePool,
        mint: rewardMint,
        governor: governor ?? null,
        tokenProgram: tokenProgramId,
      })
      .instruction();

    const rewardPoolKey = deriveRewardPoolPDA(rewardPoolDynamicProgram.programId, pk(stakePool), pk(rewardMint), nonce);

    return { publicKey: rewardPoolKey, ixs: [instruction] };
  }

  async claimRewards(data: ClaimRewardPoolArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareClaimRewardsInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the `claimRewards` instruction for the fixed or dynamic program and returns `{ ixs }` without creating
   * the reward entry; dynamic pools fetch the governor when omitted. `extParams` is only read for the invoker
   * public key; nothing is signed or sent. `tokenProgramId` defaults to the SPL Token program; pass the mint
   * owner for Token-2022 mints.
   */
  async prepareClaimRewardsInstructions(
    {
      rewardPoolNonce,
      depositNonce,
      stakePool,
      tokenProgramId = TOKEN_PROGRAM_ID,
      rewardMint,
      rewardPoolType = "fixed",
      governor,
      vote,
    }: ClaimRewardPoolArgs,
    extParams: IInteractExt,
  ) {
    const rewardPoolProgram = this.getRewardProgram(rewardPoolType);
    const { stakePoolProgram } = this.programs;
    const staker = extParams.invoker.publicKey;
    invariant(staker, "Undefined invoker publicKey");
    const rewardPoolKey = deriveRewardPoolPDA(
      rewardPoolProgram.programId,
      pk(stakePool),
      pk(rewardMint),
      rewardPoolNonce,
    );
    let ixBuilder = rewardPoolProgram.methods.claimRewards().accounts({
      stakeEntry: deriveStakeEntryPDA(stakePoolProgram.programId, pk(stakePool), staker, depositNonce),
      rewardPool: rewardPoolKey,
      claimant: staker,
      tokenProgram: tokenProgramId,
      to: getAssociatedTokenAddressSync(pk(rewardMint), staker, true, pk(tokenProgramId)),
    });

    if (this.isDynamicRewardProgram(rewardPoolProgram)) {
      if (governor === undefined) {
        governor = (await rewardPoolProgram.account.rewardPool.fetch(rewardPoolKey)).governor;
      }
      // @ts-expect-error
      ixBuilder = ixBuilder.accountsPartial({ governor, vote: vote ?? null });
    }

    return { ixs: [await ixBuilder.instruction()] };
  }

  async fundPool(data: FundPoolArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareFundPoolInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the treasury ATA instruction when needed, then the `fund_pool` instruction, and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program. Pass the mint owner for Token-2022 mints.
   */
  async prepareFundPoolInstructions(
    {
      amount,
      tokenProgramId = TOKEN_PROGRAM_ID,
      rewardMint,
      stakePool,
      feeValue,
      nonce,
      rewardPoolType = "fixed",
    }: FundPoolArgs,
    extParams: IInteractExt,
  ) {
    const rewardPoolProgram = this.getRewardProgram(rewardPoolType);
    const staker = extParams.invoker.publicKey;
    invariant(staker, "Undefined invoker publicKey");
    const existingFee = await this.getFeeValueIfExists(staker);
    const rewardMintPk = pk(rewardMint);
    const tokenProgramPk = pk(tokenProgramId);
    const treasuryATA =
      !existingFee || existingFee.streamflowFee.gtn(0)
        ? await checkOrCreateAtaBatch(
            this.connection,
            [STREAMFLOW_TREASURY_PUBLIC_KEY],
            rewardMintPk,
            extParams.invoker,
            tokenProgramPk,
          )
        : null;
    const rewardPoolPda = deriveRewardPoolPDA(rewardPoolProgram.programId, pk(stakePool), rewardMintPk, nonce);
    const accounts = {
      funder: staker,
      rewardPool: rewardPoolPda,
      from: getAssociatedTokenAddressSync(rewardMintPk, staker, true, tokenProgramPk),
      tokenProgram: tokenProgramId,
      vault: deriveRewardVaultPDA(rewardPoolProgram.programId, rewardPoolPda),
      mint: rewardMint,
      feeValue,
    };
    const instruction = await rewardPoolProgram.methods
      .fundPool(amount)
      .accountsPartial({
        ...accounts,
        // Only the dynamic program's `fund_pool` reads the stake pool (total effective stake).
        ...(this.isDynamicRewardProgram(rewardPoolProgram) ? { stakePool } : {}),
      })
      .instruction();

    return { ixs: treasuryATA ? treasuryATA.concat([instruction]) : [instruction] };
  }

  async clawback(data: ClawbackRewardPoolArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareClawbackInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the `clawback` instruction for an expired fixed reward pool and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program. Pass the mint owner for Token-2022 mints.
   */
  async prepareClawbackInstructions(
    { nonce, rewardMint, stakePool, tokenProgramId = TOKEN_PROGRAM_ID }: ClawbackRewardPoolArgs,
    extParams: IInteractExt,
  ) {
    const { rewardPoolProgram } = this.programs;
    const authority = extParams.invoker.publicKey;
    invariant(authority, "Undefined invoker publicKey");
    const rewardMintPk = pk(rewardMint);
    const tokenProgramPk = pk(tokenProgramId);
    const rewardPoolPda = deriveRewardPoolPDA(rewardPoolProgram.programId, pk(stakePool), rewardMintPk, nonce);
    const instruction = await rewardPoolProgram.methods
      .clawback()
      .accountsPartial({
        rewardPool: rewardPoolPda,
        authority,
        tokenProgram: tokenProgramId,
        to: getAssociatedTokenAddressSync(rewardMintPk, authority, true, tokenProgramPk),
      })
      .instruction();

    return { ixs: [instruction] };
  }

  async createRewardEntry(
    data: CreateRewardEntryArgs,
    extParams: IInteractWithAurhorityExt,
  ): Promise<ITransactionResult> {
    const { ixs } = await this.prepareCreateRewardEntryInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the `create_entry` instruction for the selected reward program and returns `{ ixs }`, using the invoker
   * or `extParams.authority` as staker. `extParams` is only read for the invoker public key; nothing is signed or sent.
   */
  async prepareCreateRewardEntryInstructions(
    { stakePool, rewardPoolNonce, depositNonce, rewardMint, rewardPoolType = "fixed" }: CreateRewardEntryArgs,
    extParams: IInteractWithAurhorityExt,
  ) {
    const rewardPoolProgram = this.getRewardProgram(rewardPoolType);
    const { stakePoolProgram } = this.programs;
    const invoker = extParams.invoker.publicKey;
    invariant(invoker, "Undefined invoker publicKey");
    const staker = extParams.authority ?? invoker;
    const instruction = await rewardPoolProgram.methods
      .createEntry()
      .accounts({
        payer: invoker,
        authority: staker,
        stakeEntry: deriveStakeEntryPDA(stakePoolProgram.programId, pk(stakePool), staker, depositNonce),
        rewardPool: deriveRewardPoolPDA(rewardPoolProgram.programId, pk(stakePool), pk(rewardMint), rewardPoolNonce),
      })
      .accountsPartial({
        stakePool,
      })
      .instruction();

    return { ixs: [instruction] };
  }

  async closeRewardEntry(data: CloseRewardEntryArgs, extParams: IInteractExt): Promise<ITransactionResult> {
    const { ixs } = await this.prepareCloseRewardEntryInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the `close_entry` instruction for the selected reward program and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   */
  async prepareCloseRewardEntryInstructions(
    { stakePool, rewardPoolNonce, depositNonce, rewardMint, rewardPoolType = "fixed" }: CreateRewardEntryArgs,
    extParams: IInteractExt,
  ) {
    const rewardPoolProgram = this.getRewardProgram(rewardPoolType);
    const staker = extParams.invoker.publicKey;
    invariant(staker, "Undefined invoker publicKey");
    const instruction = await rewardPoolProgram.methods
      .closeEntry(depositNonce)
      .accounts({
        authority: staker,
        rewardPool: deriveRewardPoolPDA(rewardPoolProgram.programId, pk(stakePool), pk(rewardMint), rewardPoolNonce),
      })
      .instruction();

    return { ixs: [instruction] };
  }

  async createFundDelegate(data: CreateFundDelegateArgs, extParams: IInteractExt): Promise<CreateFundDelegateResult> {
    const { ixs, tokenAccount } = await this.prepareCreateFundDelegateInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
      tokenAccount,
    };
  }

  /**
   * Builds the `create_fund_delegate` instruction and returns `{ ixs, tokenAccount }`; it fetches the reward
   * pool mint when omitted. `extParams` is only read for the invoker public key; nothing is signed or sent.
   * `tokenProgramId` defaults to the SPL Token program. Pass the mint owner for Token-2022 mints.
   */
  async prepareCreateFundDelegateInstructions(
    { rewardPool, startTs, period, expiryTs, mint, tokenProgramId = TOKEN_PROGRAM_ID }: CreateFundDelegateArgs,
    extParams: IInteractExt,
  ): Promise<CreateFundDelegatePrepareResult> {
    const { rewardPoolDynamicProgram } = this.programs;
    const authority = extParams.invoker.publicKey;
    invariant(authority, "Undefined invoker publicKey");
    const rewardPoolPk = pk(rewardPool);
    const mintPk =
      mint !== undefined ? pk(mint) : (await rewardPoolDynamicProgram.account.rewardPool.fetch(rewardPoolPk)).mint;
    const fundDelegate = deriveFundDelegatePDA(rewardPoolDynamicProgram.programId, rewardPoolPk);
    const tokenAccount = getAssociatedTokenAddressSync(mintPk, fundDelegate, true, pk(tokenProgramId));

    const instruction = await rewardPoolDynamicProgram.methods
      .createFundDelegate(startTs, period, expiryTs)
      .accountsPartial({
        rewardPool: rewardPoolPk,
        mint: mintPk,
        authority,
        tokenProgram: tokenProgramId,
      })
      .instruction();

    return { ixs: [instruction], publicKey: fundDelegate, tokenAccount };
  }

  async updateRewardPool(data: UpdateRewardPoolArgs, extParams: IInteractExt) {
    const { ixs } = await this.prepareUpdateRewardPoolInstructions(data, extParams);
    const { signature } = await this.execute(ixs, extParams);

    return {
      ixs,
      txId: signature,
    };
  }

  /**
   * Builds the `update_pool` instruction for a fixed reward pool and returns `{ ixs }`.
   * `extParams` is only read for the invoker public key; nothing is signed or sent.
   */
  async prepareUpdateRewardPoolInstructions(
    { rewardPool, rewardAmount, rewardPeriod, stakePool }: UpdateRewardPoolArgs,
    extParams: IInteractExt,
  ) {
    const { rewardPoolProgram } = this.programs;
    const invoker = extParams.invoker.publicKey;
    invariant(invoker, "Undefined invoker publicKey");
    const instruction = await rewardPoolProgram.methods
      .updatePool(rewardAmount, rewardPeriod)
      .accountsPartial({
        stakePool,
        authority: invoker,
        rewardPool,
      })
      .instruction();

    return { ixs: [instruction] };
  }

  decode<
    ProgramName extends keyof Programs = keyof Programs,
    DecodingProgram = Programs[ProgramName],
    DerivedIdl extends Idl = DecodingProgram extends Program<infer IDLType> ? IDLType : never,
    AccountName extends keyof IdlAccounts<DerivedIdl> = keyof IdlAccounts<DerivedIdl>,
    DecodedAccount = IdlAccounts<DerivedIdl>[AccountName],
  >(
    programKey: ProgramName,
    accountName: AccountName,
    accInfo: Parameters<AccountsCoder["decode"]>[1],
  ): DecodedAccount {
    const decodingProgram = this.programs[programKey];
    invariant(decodingProgram, `Decoding program with key ${programKey} is not available`);
    return decodingProgram.coder.accounts.decode(accountName.toString(), accInfo);
  }

  getDiscriminator<
    ProgramName extends keyof Programs = keyof Programs,
    DecodingProgram = Programs[ProgramName],
    DerivedIdl extends Idl = DecodingProgram extends Program<infer IDLType> ? IDLType : never,
    AccountName extends keyof IdlAccounts<DerivedIdl> = keyof IdlAccounts<DerivedIdl>,
  >(programKey: ProgramName, accountName: AccountName): number[] {
    const decodingProgram = this.programs[programKey];
    invariant(decodingProgram, `Decoding program with key ${programKey} is not available`);
    const accountEntity = decodingProgram.idl.accounts.find((acc) => acc.name === accountName);
    invariant(
      accountEntity,
      `Decoding program with key ${programKey} doesn't specify account with name ${accountName.toString()}`,
    );
    return accountEntity.discriminator;
  }

  async execute(ixs: TransactionInstruction[], extParams: IInteractExt) {
    const executionParams = unwrapExecutionParams(extParams, this.connection);

    ixs = await createAndEstimateTransaction(
      async (params) => prepareBaseInstructions(this.connection, params).concat(ixs),
      executionParams,
    );

    const { tx, hash, context } = await prepareTransaction(this.connection, ixs, extParams.invoker.publicKey);

    try {
      const signature = await signAndExecuteTransaction(
        this.connection,
        extParams.invoker,
        tx,
        {
          hash,
          context,
          commitment: this.getCommitment(),
        },
        { sendThrottler: this.sendThrottler, skipSimulation: executionParams.skipSimulation },
      );
      return { signature };
    } catch (err: unknown) {
      if (err instanceof Error) {
        const parsed: AnchorError | ProgramError | typeof err = translateError(
          err,
          parseIdlErrors(this.programs.stakePoolProgram.idl), // TODO how to catch an error from a specific program?
        );
        if (parsed) {
          throw new ContractError(err, parsed.name, parsed.message);
        }
      }
      throw err;
    }
  }

  private getRewardProgram(type: "fixed"): Program<RewardPoolProgramType>;
  private getRewardProgram(type: "dynamic"): Program<RewardPoolDynamicProgramType>;
  private getRewardProgram(
    type: "fixed" | "dynamic",
  ): Program<RewardPoolProgramType> | Program<RewardPoolDynamicProgramType>;
  private getRewardProgram(
    type: "fixed" | "dynamic",
  ): Program<RewardPoolProgramType> | Program<RewardPoolDynamicProgramType> {
    if (type === "dynamic") {
      return this.programs.rewardPoolDynamicProgram;
    } else {
      return this.programs.rewardPoolProgram;
    }
  }

  private isDynamicRewardProgram = (
    program: Program<RewardPoolProgramType> | Program<RewardPoolDynamicProgramType>,
  ): program is Program<RewardPoolDynamicProgramType> => {
    return program.programId.equals(this.programs.rewardPoolDynamicProgram.programId);
  };
}
