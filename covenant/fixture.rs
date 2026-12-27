#![cfg(test)]
// Derived from evidence/poc. Only this test module is overlaid in a disposable tree.
use super::*;
use soroban_sdk::{
    symbol_short,
    testutils::{storage::Instance as _, Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::StellarAssetClient,
};
mod policy {
    soroban_sdk::contractimport!(file = "feetrace.wasm");
}
const APR: &[u8] = include_bytes!("../fixed_apr_strategy.wasm");

macro_rules! signed {
    ($client:expr, $actor:expr, $name:literal, $args:expr) => {
        $client.mock_auths(&[MockAuth {
            address: $actor,
            invoke: &MockAuthInvoke {
                contract: &$client.address,
                fn_name: $name,
                args: $args.into_val(&$client.env),
                sub_invokes: &[],
            },
        }])
    };
}

struct Setup {
    e: Env,
    op: Address,
    c: Address,
    a: Address,
    roles: Map<u32, Address>,
    token: Address,
    strategy: Address,
    admin: Address,
}

impl Setup {
    fn new(control: bool, fee: u32, upgradeable: bool) -> Self {
        Self::setup(control, fee, upgradeable, false)
    }

    fn setup(control: bool, fee: u32, upgradeable: bool, wasm: bool) -> Self {
        let e = Env::default();
        e.cost_estimate().budget().reset_unlimited();
        e.ledger().with_mut(|l| l.timestamp = 100);
        let op = Address::generate(&e);
        let admin = Address::generate(&e);
        let token = e
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let init: Vec<Val> = vec![&e, 1000u32.into_val(&e)];
        let strategy = e.register(APR, (token.clone(), init));
        let a = Address::generate(&e);
        let c = e.register(
            policy::WASM,
            (op.clone(), a.clone(), 2000u32, 3600u64, 1000u32),
        );
        let mut roles = Map::new(&e);
        for key in 0..4u32 {
            roles.set(key, Address::generate(&e));
        }
        roles.set(
            RolesDataKey::Manager as u32,
            if control { op.clone() } else { c.clone() },
        );
        let assets = vec![
            &e,
            AssetStrategySet {
                address: token.clone(),
                strategies: vec![
                    &e,
                    common::models::Strategy {
                        address: strategy.clone(),
                        paused: false,
                        name: String::from_str(&e, "APR"),
                    },
                ],
            },
        ];
        let mut metadata = Map::new(&e);
        for (key, value) in [("name", "Test"), ("symbol", "DFT")] {
            metadata.set(String::from_str(&e, key), String::from_str(&e, value));
        }
        let args = (
            assets,
            roles.clone(),
            fee,
            admin.clone(),
            2500u32,
            Address::generate(&e),
            metadata,
            upgradeable,
        );
        if wasm {
            let bytes: &[u8] = include_bytes!("../defindex_vault.wasm");
            e.register_at(&a, bytes, args);
        } else {
            e.register_at(&a, DeFindexVault, args);
        }
        Self {
            e,
            op,
            c,
            a,
            roles,
            token,
            strategy,
            admin,
        }
    }

    fn client(&self) -> policy::Client<'_> {
        policy::Client::new(&self.e, &self.c)
    }
    fn vault(&self) -> DeFindexVaultClient<'_> {
        DeFindexVaultClient::new(&self.e, &self.a)
    }
    fn bind(&self) {
        let p = self.client();
        signed!(p, &self.op, "bind", (self.a.clone(),)).bind(&self.a);
    }
    fn time(&self, t: u64) {
        self.e.ledger().with_mut(|l| l.timestamp = t);
    }
}

#[test]
fn binding_and_control() {
    for (control, fee) in [(true, 1000), (false, 1100), (false, 2001)] {
        let s = Setup::new(control, fee, false);
        let p = s.client();
        assert!(signed!(p, &s.op, "bind", (s.a.clone(),))
            .try_bind(&s.a)
            .is_err());
        assert!(!p.policy().bound);
        if control {
            let v = s.vault();
            signed!(v, &s.op, "lock_fees", (Some(2500u32),)).lock_fees(&Some(2500));
            assert_eq!(v.get_fees().0, 2500);
        }
    }
    let s = Setup::new(false, 1000, false);
    let p = s.client();
    assert!(signed!(p, &s.op, "schedule", (1u64, 2000u32))
        .try_schedule(&1, &2000)
        .is_err());
    assert!(signed!(p, &s.op, "bind", (s.strategy.clone(),))
        .try_bind(&s.strategy)
        .is_err());
    assert!(signed!(p, &s.admin, "bind", (s.a.clone(),))
        .try_bind(&s.a)
        .is_err());
    s.bind();
    assert!(signed!(p, &s.op, "bind", (s.a.clone(),))
        .try_bind(&s.a)
        .is_err());
}

#[test]
fn no_manager_bypass() {
    for upgradeable in [false, true] {
        let s = Setup::new(false, 1000, upgradeable);
        s.bind();
        let v = s.vault();
        let hash = s.e.deployer().upload_contract_wasm(APR);
        for who in [
            s.op.clone(),
            s.roles.get(0).unwrap(),
            s.roles.get(1).unwrap(),
            s.roles.get(3).unwrap(),
            s.admin.clone(),
        ] {
            assert!(signed!(v, &who, "lock_fees", (Some(2500u32),))
                .try_lock_fees(&Some(2500))
                .is_err());
            assert!(signed!(v, &who, "set_manager", (who.clone(),))
                .try_set_manager(&who)
                .is_err());
            assert!(signed!(v, &who, "upgrade", (hash.clone(),))
                .try_upgrade(&hash)
                .is_err());
        }
        assert_eq!(v.get_manager(), s.c);
        assert_eq!(v.get_fees(), (1000, 2500));
    }
}

#[test]
fn notice_and_identity() {
    let s = Setup::new(false, 1000, false);
    s.bind();
    let p = s.client();
    let v = s.vault();
    assert!(signed!(p, &s.admin, "schedule", (1u64, 2000u32))
        .try_schedule(&1, &2000)
        .is_err());
    for fee in [1000u32, 2001, 9001, u32::MAX] {
        assert!(signed!(p, &s.op, "schedule", (1u64, fee))
            .try_schedule(&1, &fee)
            .is_err());
    }
    signed!(p, &s.op, "schedule", (1u64, 2000u32)).schedule(&1, &2000);
    assert!(signed!(p, &s.op, "schedule", (2u64, 0u32))
        .try_schedule(&2, &0)
        .is_err());
    assert!(signed!(p, &s.admin, "cancel", (1u64,))
        .try_cancel(&1)
        .is_err());
    assert!(signed!(p, &s.op, "cancel", (2u64,)).try_cancel(&2).is_err());
    s.time(3699);
    signed!(p, &s.op, "cancel", (1u64,)).cancel(&1);
    assert!(signed!(p, &s.op, "schedule", (1u64, 2000u32))
        .try_schedule(&1, &2000)
        .is_err());
    let q = signed!(p, &s.op, "schedule", (2u64, 2000u32)).schedule(&2, &2000);
    assert_eq!(q.earliest, 7299);
    s.time(7298);
    assert!(p.try_execute(&2).is_err());
    s.time(7299);
    assert!(p.try_execute(&1).is_err());
    assert_eq!(v.get_fees().0, 1000);
    p.execute(&2);
    assert!(p.try_execute(&2).is_err());
    assert_eq!(v.get_fees().0, 2000);
    signed!(p, &s.op, "schedule", (3u64, 0u32)).schedule(&3, &0);
    s.time(10898);
    assert!(p.try_execute(&3).is_err());
    s.time(10900);
    p.execute(&3);
    assert_eq!(v.get_fees().0, 0);
    s.time(u64::MAX - 1);
    assert!(signed!(p, &s.op, "schedule", (4u64, 1u32))
        .try_schedule(&4, &1)
        .is_err());
    assert_eq!(p.policy().last_id, 3);
}

#[test]
fn renewal() {
    let s = Setup::new(false, 1000, false);
    s.bind();
    let p = s.client();
    signed!(p, &s.op, "schedule", (1u64, 1800u32)).schedule(&1, &1800);
    let ttl = || s.e.as_contract(&s.c, || s.e.storage().instance().get_ttl());
    let before = ttl();
    assert!(before >= 518399);
    s.e.ledger().with_mut(|l| l.sequence_number += before - 100);
    assert_eq!(ttl(), 100);
    assert!(matches!(p.policy().pending, policy::Pending::Change(q) if q.id == 1));
    assert!(ttl() >= 518399);
}
#[test]
fn missing_state() {
    let s = Setup::new(false, 1000, false);
    s.bind();
    let p = s.client();
    s.e.as_contract(&s.c, || {
        s.e.storage().instance().remove(&symbol_short!("policy"))
    });
    assert!(p.try_policy().is_err());
    assert!(p.try_execute(&1).is_err());
    assert!(signed!(p, &s.op, "bind", (s.a.clone(),))
        .try_bind(&s.a)
        .is_err());
}

#[test]
fn checkpoint_and_rollback() {
    checkpoint(false);
}
#[test]
fn all_wasm_checkpoint() {
    checkpoint(true);
}
fn checkpoint(wasm: bool) {
    let s = Setup::setup(false, 1000, false, wasm);
    s.bind();
    let e = &s.e;
    let p = s.client();
    let v = s.vault();
    let depositor = Address::generate(e);
    let mint = StellarAssetClient::new(e, &s.token);
    let amount = 315_360_000i128;
    for dest in [&depositor, &s.strategy] {
        signed!(mint, &s.admin, "mint", (dest.clone(), amount)).mint(dest, &amount);
    }
    let amounts = vec![e, amount];
    let transfer = MockAuthInvoke {
        contract: &s.token,
        fn_name: "transfer",
        args: (depositor.clone(), s.a.clone(), amount).into_val(e),
        sub_invokes: &[],
    };
    let (_, shares, _) = v
        .mock_auths(&[MockAuth {
            address: &depositor,
            invoke: &MockAuthInvoke {
                contract: &s.a,
                fn_name: "deposit",
                args: (amounts.clone(), amounts.clone(), depositor.clone(), false).into_val(e),
                sub_invokes: &[transfer],
            },
        }])
        .deposit(&amounts, &amounts, &depositor, &false);
    assert_eq!(shares, amount);
    let owned = if wasm {
        TokenClient::new(e, &s.a).balance(&depositor)
    } else {
        use soroban_sdk::token::Interface as _;
        e.as_contract(&s.a, || VaultToken::balance(e.clone(), depositor.clone()))
    };
    assert_eq!(owned, amount - 1000);
    let rb = s.roles.get(3).unwrap();
    let ins = vec![e, Instruction::Invest(s.strategy.clone(), amount)];
    signed!(v, &rb, "rebalance", (rb.clone(), ins.clone())).rebalance(&rb, &ins);
    let read = || e.as_contract(&s.a, || get_report(e, &s.strategy));
    let baseline = v.report().get(0).unwrap();
    assert_eq!((baseline.prev_balance, baseline.locked_fee), (amount, 0));
    signed!(p, &s.op, "schedule", (1u64, 1800u32)).schedule(&1, &1800);
    s.time(3700);
    let strategy = DeFindexStrategyClient::new(e, &s.strategy);
    strategy.harvest(&s.a, &None);
    assert_eq!(strategy.balance(&s.a), amount + 3600);

    // Inject an impossible accumulated fee in test storage. The real report
    // writes first and the real lock then fails checked_add.
    let mut fault = baseline.clone();
    fault.locked_fee = i128::MAX;
    e.as_contract(&s.a, || set_report(e, &s.strategy, &fault));
    assert!(p.try_execute(&1).is_err());
    assert_eq!(read(), fault);
    assert_eq!(v.get_fees().0, 1000);
    assert!(matches!(p.policy().pending, policy::Pending::Change(q) if q.id == 1));
    e.as_contract(&s.a, || set_report(e, &s.strategy, &baseline));
    p.execute(&1);
    let r = read();
    assert_eq!(
        (r.prev_balance, r.gains_or_losses, r.locked_fee),
        (amount + 3600, 0, 360)
    );
    assert_eq!(v.get_fees(), (1800, 2500));
    assert!(matches!(p.policy().pending, policy::Pending::Empty));
    signed!(p, &s.op, "schedule", (2u64, 0u32)).schedule(&2, &0);
    s.time(7300);
    strategy.harvest(&s.a, &None);
    p.execute(&2);
    assert_eq!(read().locked_fee, 360 + 648);
    assert_eq!(v.get_fees().0, 0);

    if wasm {
        // Stress only: accrue beyond the actual reserve. The quoted claim
        // can exceed liquidity even when the vault has zero performance fee.
        s.time(7300 + 11 * 31_536_000);
        strategy.harvest(&s.a, &None);
        let position = strategy.balance(&s.a);
        let token = TokenClient::new(e, &s.token);
        let liquid = token.balance(&s.strategy);
        let min = v.get_asset_amounts_per_shares(&owned);
        let out = min.get(0).unwrap();
        assert!(out > liquid);
        let before = read();
        let args = (owned, min.clone(), depositor.clone());
        assert!(signed!(v, &depositor, "withdraw", args.clone())
            .try_withdraw(&owned, &min, &depositor)
            .is_err());
        assert_eq!(read(), before);
        assert_eq!(strategy.balance(&s.a), position);
        assert_eq!(token.balance(&s.strategy), liquid);
        assert_eq!(TokenClient::new(e, &s.a).balance(&depositor), owned);
        assert_eq!(token.balance(&depositor), 0);
        // Only change funding, then retry the identical authorized call.
        signed!(mint, &s.admin, "mint", (s.strategy.clone(), amount)).mint(&s.strategy, &amount);
        assert_eq!(
            signed!(v, &depositor, "withdraw", args).withdraw(&owned, &min, &depositor),
            min
        );
        assert_eq!(token.balance(&depositor), out);
        assert_eq!(TokenClient::new(e, &s.a).balance(&depositor), 0);
    }
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn reject_zero_delay() {
    let e = Env::default();
    e.register(
        policy::WASM,
        (
            Address::generate(&e),
            Address::generate(&e),
            2000u32,
            0u64,
            1000u32,
        ),
    );
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn reject_excess_cap() {
    let e = Env::default();
    e.register(
        policy::WASM,
        (
            Address::generate(&e),
            Address::generate(&e),
            9001u32,
            1u64,
            1000u32,
        ),
    );
}

#[test]
fn reject_drift_and_id_overflow() {
    let s = Setup::new(false, 1000, false);
    s.bind();
    let p = s.client();
    signed!(p, &s.op, "schedule", (1u64, 1800u32)).schedule(&1, &1800);
    s.time(3700);
    // Test-only storage faults, never an authorization for the manager.
    s.e.as_contract(&s.a, || set_vault_fee(&s.e, &1100));
    assert!(p.try_execute(&1).is_err());
    assert_eq!(s.vault().get_fees().0, 1100);
    s.e.as_contract(&s.a, || {
        set_vault_fee(&s.e, &1000);
        s.e.storage()
            .instance()
            .set(&RolesDataKey::Manager, &s.admin);
    });
    assert!(p.try_execute(&1).is_err());
    assert!(matches!(p.policy().pending,policy::Pending::Change(q) if q.id==1));
    signed!(p, &s.op, "cancel", (1u64,)).cancel(&1);
    s.e.as_contract(&s.a, || {
        s.e.storage().instance().set(&RolesDataKey::Manager, &s.c)
    });
    assert_eq!(s.vault().get_manager(), s.c);
    let mut state = p.policy();
    state.last_id = u64::MAX;
    s.e.as_contract(&s.c, || {
        s.e.storage()
            .instance()
            .set(&symbol_short!("policy"), &state)
    });
    assert!(signed!(p, &s.op, "schedule", (0u64, 1800u32))
        .try_schedule(&0, &1800)
        .is_err());
    assert_eq!(p.policy().last_id, u64::MAX);
}
