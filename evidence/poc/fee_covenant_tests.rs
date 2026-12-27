#![cfg(test)]
use super::*;
use soroban_sdk::{contracttype, testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke}};

#[contracttype]
#[derive(Clone)]
enum Key { Operator, Vault, Pending }
#[contract]
struct Covenant;
#[contractimpl]
impl Covenant {
    pub fn __constructor(e: Env, operator: Address) {
        e.storage().instance().set(&Key::Operator, &operator);
    }
    pub fn bind(e: Env, vault: Address) {
        let operator: Address = e.storage().instance().get(&Key::Operator).unwrap();
        operator.require_auth();
        assert!(!e.storage().instance().has(&Key::Vault));
        let client = DeFindexVaultClient::new(&e, &vault);
        assert!(client.get_manager() == e.current_contract_address());
        assert!(client.get_fees().0 <= 2000);
        e.storage().instance().set(&Key::Vault, &vault);
    }
    pub fn schedule(e: Env, fee: u32) {
        let operator: Address = e.storage().instance().get(&Key::Operator).unwrap();
        operator.require_auth();
        assert!(fee <= 2000);
        assert!(e.storage().instance().has(&Key::Vault));
        let eligible = e.ledger().timestamp().checked_add(3600).unwrap();
        e.storage().instance().set(&Key::Pending, &(fee, eligible));
    }
    pub fn execute(e: Env) {
        let (fee, eligible): (u32, u64) = e.storage().instance().get(&Key::Pending).unwrap();
        assert!(e.ledger().timestamp() >= eligible);
        assert!(fee <= 2000);
        let vault: Address = e.storage().instance().get(&Key::Vault).unwrap();
        let client = DeFindexVaultClient::new(&e, &vault);
        client.report();
        client.lock_fees(&None);
        client.lock_fees(&Some(fee));
        e.storage().instance().remove(&Key::Pending);
    }
}
fn vault(e: &Env, manager: &Address, other: &Address, upgradeable: bool) -> Address {
    let token = e.register_stellar_asset_contract_v2(other.clone()).address();
    let assets = vec![e, AssetStrategySet { address: token, strategies: Vec::new(e) }];
    let mut roles = Map::new(e);
    roles.set(RolesDataKey::Manager as u32, manager.clone());
    roles.set(RolesDataKey::EmergencyManager as u32, other.clone());
    roles.set(RolesDataKey::VaultFeeReceiver as u32, other.clone());
    roles.set(RolesDataKey::RebalanceManager as u32, other.clone());
    let mut metadata = Map::new(e);
    metadata.set(String::from_str(e,"name"), String::from_str(e,"Test"));
    metadata.set(String::from_str(e,"symbol"), String::from_str(e,"DFT"));
    e.register(DeFindexVault, (assets, roles, 1000u32, other.clone(), 2500u32, other.clone(), metadata, upgradeable))
}
#[test]
fn unprotected_manager_can_change_fee_immediately() {
    let e = Env::default();
    let operator = Address::generate(&e);
    let a = vault(&e, &operator, &operator, true);
    let v = DeFindexVaultClient::new(&e,&a);
    assert_eq!(v.get_fees().0, 1000);
    let new_fee = Some(2500u32);
    v.mock_auths(&[MockAuth { address: &operator, invoke: &MockAuthInvoke { contract: &a, fn_name: "lock_fees", args: (new_fee,).into_val(&e), sub_invokes: &[] } }]).lock_fees(&new_fee);
    assert_eq!(v.get_fees().0, 2500);
}
#[test]
fn protected_manager_requires_delay_and_cap_and_blocks_direct_operations() {
    let e = Env::default();
    let operator = Address::generate(&e);
    let c = e.register(Covenant, (operator.clone(),));
    let a = vault(&e, &c, &operator, true);
    let v = DeFindexVaultClient::new(&e,&a);
    let policy = CovenantClient::new(&e,&c);
    policy.mock_auths(&[MockAuth { address: &operator, invoke: &MockAuthInvoke { contract: &c, fn_name: "bind", args: (a.clone(),).into_val(&e), sub_invokes: &[] } }]).bind(&a);
    let new_fee = Some(2500u32);
    assert!(v.mock_auths(&[MockAuth { address: &operator, invoke: &MockAuthInvoke { contract: &a, fn_name: "lock_fees", args: (new_fee,).into_val(&e), sub_invokes: &[] } }]).try_lock_fees(&new_fee).is_err());
    assert!(v.mock_auths(&[MockAuth { address: &operator, invoke: &MockAuthInvoke { contract: &a, fn_name: "set_manager", args: (operator.clone(),).into_val(&e), sub_invokes: &[] } }]).try_set_manager(&operator).is_err());
    let wasm_hash = e.deployer().upload_contract_wasm(*include_bytes!("../../soroswap/soroswap_pair.wasm"));
    assert!(v.mock_auths(&[MockAuth { address: &operator, invoke: &MockAuthInvoke { contract: &a, fn_name: "upgrade", args: (wasm_hash.clone(),).into_val(&e), sub_invokes: &[] } }]).try_upgrade(&wasm_hash).is_err());
    assert!(policy.try_schedule(&1800).is_err());
    assert!(policy.mock_auths(&[MockAuth { address: &operator, invoke: &MockAuthInvoke { contract: &c, fn_name: "schedule", args: (2500u32,).into_val(&e), sub_invokes: &[] } }]).try_schedule(&2500).is_err());
    policy.mock_auths(&[MockAuth { address: &operator, invoke: &MockAuthInvoke { contract: &c, fn_name: "schedule", args: (1800u32,).into_val(&e), sub_invokes: &[] } }]).schedule(&1800);
    assert!(policy.try_execute().is_err());
    assert_eq!(v.get_fees().0, 1000);
    let now = e.ledger().timestamp();
    e.ledger().with_mut(|li| li.timestamp = now + 3599);
    assert!(policy.try_execute().is_err());
    e.ledger().with_mut(|li| li.timestamp = now + 3600);
    policy.execute();
    assert_eq!(v.get_fees().0, 1800);
    assert!(policy.try_execute().is_err());
    assert_eq!(v.get_manager(), c);
}
