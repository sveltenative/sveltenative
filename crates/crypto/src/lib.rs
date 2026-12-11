use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use x25519_dalek::{PublicKey, StaticSecret};
use zeroize::{Zeroize, Zeroizing};

struct Entry {
    bytes: Zeroizing<Vec<u8>>,
    extractable: bool,
    refs: usize,
}

#[derive(Default)]
struct Store {
    next: u64,
    keys: HashMap<u64, Entry>,
    seal: Option<Zeroizing<[u8; 32]>>,
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);

const SEALED: u8 = 1;
const NONCE: usize = 12;

fn store() -> MutexGuard<'static, Option<Store>> {
    let mut guard = STORE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if guard.is_none() {
        *guard = Some(Store::default());
    }
    guard
}

fn with_store<T>(body: impl FnOnce(&mut Store) -> T) -> T {
    let mut guard = store();
    body(guard.as_mut().expect("store"))
}

pub fn insert(bytes: Zeroizing<Vec<u8>>, extractable: bool) -> u64 {
    with_store(|store| {
        store.next += 1;
        let id = store.next;
        store.keys.insert(
            id,
            Entry {
                bytes,
                extractable,
                refs: 1,
            },
        );
        id
    })
}

pub fn read(handle: u64) -> Option<Zeroizing<Vec<u8>>> {
    with_store(|store| store.keys.get(&handle).map(|entry| entry.bytes.clone()))
}

pub fn is_extractable(handle: u64) -> Option<bool> {
    with_store(|store| store.keys.get(&handle).map(|entry| entry.extractable))
}

pub fn retain(handle: u64) {
    with_store(|store| {
        if let Some(entry) = store.keys.get_mut(&handle) {
            entry.refs += 1;
        }
    });
}

pub fn release(handle: u64) {
    with_store(|store| {
        let Some(entry) = store.keys.get_mut(&handle) else {
            return;
        };
        entry.refs -= 1;
        if entry.refs == 0 {
            store.keys.remove(&handle);
        }
    });
}

pub fn random(length: usize) -> Option<Zeroizing<Vec<u8>>> {
    let mut bytes = Zeroizing::new(vec![0; length]);
    getrandom::fill(&mut bytes).ok()?;
    Some(bytes)
}

fn seal_key(store: &mut Store) -> Option<Zeroizing<[u8; 32]>> {
    if store.seal.is_none() {
        let mut key = Zeroizing::new([0; 32]);
        getrandom::fill(key.as_mut()).ok()?;
        store.seal = Some(key);
    }
    store.seal.clone()
}

pub fn set_seal_key(key: [u8; 32]) {
    with_store(|store| store.seal = Some(Zeroizing::new(key)));
}

pub fn seal(handle: u64) -> Option<Vec<u8>> {
    let (key, mut plain) = with_store(|store| {
        let entry = store.keys.get(&handle)?;
        let mut plain = Zeroizing::new(Vec::with_capacity(entry.bytes.len() + 1));
        plain.push(u8::from(entry.extractable));
        plain.extend_from_slice(&entry.bytes);
        Some((seal_key(store)?, plain))
    })?;
    let mut nonce = [0; NONCE];
    getrandom::fill(&mut nonce).ok()?;
    let cipher = ChaCha20Poly1305::new(&Key::from(*key));
    let sealed = cipher
        .encrypt(
            &Nonce::from(nonce),
            Payload {
                msg: &plain,
                aad: &[SEALED],
            },
        )
        .ok();
    plain.zeroize();
    let mut out = vec![SEALED];
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&sealed?);
    Some(out)
}

pub fn unseal(sealed: &[u8]) -> Option<u64> {
    if sealed.len() < 1 + NONCE || sealed[0] != SEALED {
        return None;
    }
    let key = with_store(seal_key)?;
    let cipher = ChaCha20Poly1305::new(&Key::from(*key));
    let plain = Zeroizing::new(
        cipher
            .decrypt(
                &Nonce::try_from(&sealed[1..=NONCE]).ok()?,
                Payload {
                    msg: &sealed[1 + NONCE..],
                    aad: &[SEALED],
                },
            )
            .ok()?,
    );
    let (&flag, bytes) = plain.split_first()?;
    Some(insert(Zeroizing::new(bytes.to_vec()), flag == 1))
}

fn seed(handle: u64) -> Option<Zeroizing<[u8; 32]>> {
    let bytes = read(handle)?;
    let seed: [u8; 32] = bytes.as_slice().try_into().ok()?;
    Some(Zeroizing::new(seed))
}

pub fn ed25519_public(handle: u64) -> Option<[u8; 32]> {
    let key = SigningKey::from_bytes(&*seed(handle)?);
    Some(key.verifying_key().to_bytes())
}

pub fn ed25519_sign(handle: u64, message: &[u8]) -> Option<[u8; 64]> {
    let key = SigningKey::from_bytes(&*seed(handle)?);
    Some(key.sign(message).to_bytes())
}

pub fn ed25519_verify(public: &[u8; 32], message: &[u8], signature: &[u8; 64]) -> bool {
    let Ok(key) = VerifyingKey::from_bytes(public) else {
        return false;
    };
    key.verify(message, &Signature::from_bytes(signature))
        .is_ok()
}

pub fn x25519_public(handle: u64) -> Option<[u8; 32]> {
    let secret = StaticSecret::from(*seed(handle)?);
    Some(PublicKey::from(&secret).to_bytes())
}

pub fn x25519_derive(handle: u64, peer: &[u8; 32]) -> Option<Zeroizing<[u8; 32]>> {
    let secret = StaticSecret::from(*seed(handle)?);
    let shared = secret.diffie_hellman(&PublicKey::from(*peer));
    if !shared.was_contributory() {
        return None;
    }
    Some(Zeroizing::new(shared.to_bytes()))
}

unsafe fn slice<'a>(pointer: *const u8, length: usize) -> &'a [u8] {
    if length == 0 || pointer.is_null() {
        &[]
    } else {
        unsafe { std::slice::from_raw_parts(pointer, length) }
    }
}

unsafe fn write(out: *mut u8, capacity: usize, bytes: &[u8]) -> usize {
    if !out.is_null() && capacity >= bytes.len() {
        unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr(), out, bytes.len()) };
    }
    bytes.len()
}

/// # Safety
/// `bytes` must point to `length` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_crypto_key_new(
    bytes: *const u8,
    length: usize,
    extractable: bool,
) -> u64 {
    insert(
        Zeroizing::new(unsafe { slice(bytes, length) }.to_vec()),
        extractable,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn sn_crypto_key_random(length: usize, extractable: bool) -> u64 {
    random(length).map_or(0, |bytes| insert(bytes, extractable))
}

#[unsafe(no_mangle)]
pub extern "C" fn sn_crypto_key_retain(handle: u64) {
    retain(handle);
}

#[unsafe(no_mangle)]
pub extern "C" fn sn_crypto_key_release(handle: u64) {
    release(handle);
}

#[unsafe(no_mangle)]
pub extern "C" fn sn_crypto_key_extractable(handle: u64) -> bool {
    is_extractable(handle).unwrap_or(false)
}

/// # Safety
/// `out` must point to `capacity` writable bytes or be null.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_crypto_key_read(handle: u64, out: *mut u8, capacity: usize) -> usize {
    read(handle).map_or(usize::MAX, |bytes| unsafe { write(out, capacity, &bytes) })
}

/// # Safety
/// `key` must point to 32 readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_crypto_set_seal_key(key: *const u8) {
    if let Ok(key) = unsafe { slice(key, 32) }.try_into() {
        set_seal_key(key);
    }
}

/// # Safety
/// `out` must point to `capacity` writable bytes or be null.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_crypto_seal(handle: u64, out: *mut u8, capacity: usize) -> usize {
    seal(handle).map_or(usize::MAX, |sealed| unsafe {
        write(out, capacity, &sealed)
    })
}

/// # Safety
/// `sealed` must point to `length` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_crypto_unseal(sealed: *const u8, length: usize) -> u64 {
    unseal(unsafe { slice(sealed, length) }).unwrap_or(0)
}

/// # Safety
/// `out` must point to 32 writable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_ed25519_public(handle: u64, out: *mut u8) -> bool {
    ed25519_public(handle).is_some_and(|public| unsafe { write(out, 32, &public) } == 32)
}

/// # Safety
/// `message` must point to `length` readable bytes and `out` to 64 writable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_ed25519_sign(
    handle: u64,
    message: *const u8,
    length: usize,
    out: *mut u8,
) -> bool {
    ed25519_sign(handle, unsafe { slice(message, length) })
        .is_some_and(|signature| unsafe { write(out, 64, &signature) } == 64)
}

/// # Safety
/// `public` must point to 32 readable bytes, `message` to `length`, and `signature` to 64.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_ed25519_verify(
    public: *const u8,
    message: *const u8,
    length: usize,
    signature: *const u8,
) -> bool {
    let (Ok(public), Ok(signature)) = (
        <[u8; 32]>::try_from(unsafe { slice(public, 32) }),
        <[u8; 64]>::try_from(unsafe { slice(signature, 64) }),
    ) else {
        return false;
    };
    ed25519_verify(&public, unsafe { slice(message, length) }, &signature)
}

/// # Safety
/// `out` must point to 32 writable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_x25519_public(handle: u64, out: *mut u8) -> bool {
    x25519_public(handle).is_some_and(|public| unsafe { write(out, 32, &public) } == 32)
}

/// # Safety
/// `peer` must point to 32 readable bytes and `out` to 32 writable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_x25519_derive(handle: u64, peer: *const u8, out: *mut u8) -> bool {
    let Ok(peer) = <[u8; 32]>::try_from(unsafe { slice(peer, 32) }) else {
        return false;
    };
    x25519_derive(handle, &peer)
        .is_some_and(|shared| unsafe { write(out, 32, shared.as_ref()) } == 32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signs_and_verifies_rfc_8032_test_one() {
        let seed = hex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
        let handle = insert(Zeroizing::new(seed), false);
        let public = ed25519_public(handle).expect("public");
        assert_eq!(
            public.to_vec(),
            hex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a")
        );
        let signature = ed25519_sign(handle, b"").expect("signature");
        assert!(ed25519_verify(&public, b"", &signature));
        assert!(!ed25519_verify(&public, b"x", &signature));
        release(handle);
        assert!(read(handle).is_none());
    }

    #[test]
    fn derives_rfc_7748_shared_secret() {
        let alice = insert(
            Zeroizing::new(hex(
                "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a",
            )),
            false,
        );
        let bob: [u8; 32] = hex("de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f")
            .try_into()
            .expect("peer");
        let shared = x25519_derive(alice, &bob).expect("shared");
        assert_eq!(
            shared.to_vec(),
            hex("4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742")
        );
        assert!(x25519_derive(alice, &[0; 32]).is_none());
    }

    #[test]
    fn seals_and_unseals_with_the_extractable_flag() {
        let handle = insert(Zeroizing::new(vec![1, 2, 3]), false);
        let sealed = seal(handle).expect("sealed");
        let copy = unseal(&sealed).expect("copy");
        assert_eq!(read(copy).expect("bytes").to_vec(), vec![1, 2, 3]);
        assert_eq!(is_extractable(copy), Some(false));
        let mut tampered = sealed;
        let last = tampered.len() - 1;
        tampered[last] ^= 1;
        assert!(unseal(&tampered).is_none());
    }

    fn hex(text: &str) -> Vec<u8> {
        (0..text.len())
            .step_by(2)
            .map(|index| u8::from_str_radix(&text[index..index + 2], 16).expect("hex"))
            .collect()
    }
}
