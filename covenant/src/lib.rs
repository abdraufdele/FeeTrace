#![no_std]
use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, symbol_short, Address,
    Env, Val,
};

#[contractclient(name = "VaultClient")]
pub trait Vault {
    fn get_manager(e: Env) -> Address;
    fn get_fees(e: Env) -> (u32, u32);
    fn report(e: Env) -> Val;
    fn lock_fees(e: Env, rate: Option<u32>) -> Val;
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Config = 1,
    Binding = 2,
    Drift = 3,
    Busy = 4,
    Rate = 5,
    Stale = 6,
    Early = 7,
    Overflow = 8,
    Missing = 9,
}

#[contracttype]
#[derive(Clone)]
pub struct Proposal {
    pub id: u64,
    pub old: u32,
    pub new: u32,
    pub scheduled: u64,
    pub earliest: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum Pending {
    Empty,
    Change(Proposal),
}

#[contracttype]
#[derive(Clone)]
pub struct Policy {
    pub operator: Address,
    pub vault: Address,
    pub cap: u32,
    pub delay: u64,
    pub bound: bool,
    pub rate: u32,
    pub last_id: u64,
    pub pending: Pending,
}

fn save(e: &Env, p: &Policy) {
    e.storage().instance().set(&symbol_short!("policy"), p);
    renew(e);
}

fn renew(e: &Env) {
    e.storage().instance().extend_ttl(120_960, 518_400);
}

fn verify(e: &Env, p: &Policy) -> Result<(), Error> {
    let v = VaultClient::new(e, &p.vault);
    if v.get_manager() != e.current_contract_address() || v.get_fees().0 != p.rate {
        return Err(Error::Drift);
    }
    Ok(())
}

fn exact(p: &Policy, id: u64) -> Result<Proposal, Error> {
    match &p.pending {
        Pending::Change(q) if q.id == id => Ok(q.clone()),
        _ => Err(Error::Stale),
    }
}

#[contract]
pub struct Covenant;

#[contractimpl]
impl Covenant {
    pub fn __constructor(
        e: Env,
        operator: Address,
        vault: Address,
        cap: u32,
        delay: u64,
        initial: u32,
    ) -> Result<(), Error> {
        if cap > 9000
            || initial > cap
            || delay == 0
            || operator == vault
            || operator == e.current_contract_address()
            || vault == e.current_contract_address()
            || e.ledger().timestamp().checked_add(delay).is_none()
            || e.storage().instance().has(&symbol_short!("policy"))
        {
            return Err(Error::Config);
        }
        save(
            &e,
            &Policy {
                operator,
                vault,
                cap,
                delay,
                bound: false,
                rate: initial,
                last_id: 0,
                pending: Pending::Empty,
            },
        );
        Ok(())
    }

    pub fn policy(e: Env) -> Result<Policy, Error> {
        let p = e
            .storage()
            .instance()
            .get(&symbol_short!("policy"))
            .ok_or(Error::Missing)?;
        renew(&e);
        Ok(p)
    }

    pub fn bind(e: Env, vault: Address) -> Result<(), Error> {
        let mut p = Self::policy(e.clone())?;
        p.operator.require_auth();
        if p.bound || p.vault != vault {
            return Err(Error::Binding);
        }
        verify(&e, &p)?;
        p.bound = true;
        save(&e, &p);
        e.events().publish((symbol_short!("bound"),), p);
        Ok(())
    }

    pub fn schedule(e: Env, id: u64, rate: u32) -> Result<Proposal, Error> {
        let mut p = Self::policy(e.clone())?;
        p.operator.require_auth();
        if !p.bound {
            return Err(Error::Binding);
        }
        if matches!(p.pending, Pending::Change(_)) {
            return Err(Error::Busy);
        }
        if id != p.last_id.checked_add(1).ok_or(Error::Overflow)? {
            return Err(Error::Stale);
        }
        if rate > p.cap || rate == p.rate {
            return Err(Error::Rate);
        }
        verify(&e, &p)?;
        let scheduled = e.ledger().timestamp();
        let earliest = scheduled.checked_add(p.delay).ok_or(Error::Overflow)?;
        let q = Proposal {
            id,
            old: p.rate,
            new: rate,
            scheduled,
            earliest,
        };
        p.last_id = id;
        p.pending = Pending::Change(q.clone());
        save(&e, &p);
        e.events()
            .publish((symbol_short!("scheduled"), id), q.clone());
        Ok(q)
    }

    pub fn cancel(e: Env, id: u64) -> Result<(), Error> {
        let mut p = Self::policy(e.clone())?;
        p.operator.require_auth();
        let q = exact(&p, id)?;
        p.pending = Pending::Empty;
        save(&e, &p);
        e.events().publish((symbol_short!("cancelled"), id), q);
        Ok(())
    }

    pub fn execute(e: Env, id: u64) -> Result<(), Error> {
        let mut p = Self::policy(e.clone())?;
        let q = exact(&p, id)?;
        if e.ledger().timestamp() < q.earliest {
            return Err(Error::Early);
        }
        if !p.bound || q.old != p.rate || q.new > p.cap {
            return Err(Error::Drift);
        }
        verify(&e, &p)?;
        let v = VaultClient::new(&e, &p.vault);
        v.report();
        v.lock_fees(&None);
        v.lock_fees(&Some(q.new));
        p.rate = q.new;
        verify(&e, &p)?;
        p.pending = Pending::Empty;
        save(&e, &p);
        e.events().publish((symbol_short!("executed"), id), q);
        Ok(())
    }
}
