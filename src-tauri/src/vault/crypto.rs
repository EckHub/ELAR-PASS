use aes_gcm::{
    aead::{Aead, Payload},
    Aes256Gcm, KeyInit, Nonce,
};
use argon2::{Algorithm, Argon2, Block, Params, Version};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as BASE64, Engine};
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

pub type Result<T> = std::result::Result<T, &'static str>;
pub type Key = Zeroizing<[u8; 32]>;
const VERSION: u32 = 1;

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Sealed {
    nonce: [u8; 12],
    ciphertext: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Wrapper {
    salt: [u8; 16],
    sealed: Sealed,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Envelope {
    version: u32,
    pub id: String,
    password: Wrapper,
    recovery: Wrapper,
    payload: Sealed,
}

pub fn random<const N: usize>() -> Result<[u8; N]> {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).map_err(|_| "random")?;
    Ok(bytes)
}

pub fn token() -> Result<String> {
    Ok(BASE64.encode(random::<24>()?))
}

fn recovery_key() -> Result<Zeroizing<String>> {
    const ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let bytes = Zeroizing::new(random::<16>()?);
    let mut carry = 0u16;
    let mut bits = 0u8;
    let mut output = Zeroizing::new(String::with_capacity(26));
    for byte in &*bytes {
        carry = (carry << 8) | u16::from(*byte);
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            output.push(ALPHABET[usize::from((carry >> bits) & 31)] as char);
        }
    }
    if bits > 0 {
        output.push(ALPHABET[usize::from((carry << (5 - bits)) & 31)] as char);
    }
    Ok(output)
}

fn normalize_recovery(secret: &str) -> Zeroizing<String> {
    // Legacy ADIM 02 keys are 43-character, case-sensitive base64url strings.
    let stripped = Zeroizing::new(
        secret
            .chars()
            .filter(|character| *character != '-' && !character.is_whitespace())
            .map(|character| character.to_ascii_uppercase())
            .collect::<String>(),
    );
    if stripped.len() == 26
        && stripped
            .bytes()
            .all(|b| b.is_ascii_uppercase() || (b'2'..=b'7').contains(&b))
    {
        stripped
    } else {
        Zeroizing::new(secret.trim().to_owned())
    }
}

fn derive(secret: &str, salt: &[u8; 16]) -> Result<Key> {
    // RFC 9106's memory-constrained profile, with fixed validated parameters per version.
    let params = Params::new(64 * 1024, 3, 4, Some(32)).map_err(|_| "crypto")?;
    let mut memory = Zeroizing::new(vec![Block::default(); params.block_count()]);
    let kdf = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = Zeroizing::new([0; 32]);
    kdf.hash_password_into_with_memory(secret.as_bytes(), salt, &mut *key, &mut *memory)
        .map_err(|_| "crypto")?;
    Ok(key)
}

fn seal(key: &Key, plaintext: &[u8], aad: &[u8]) -> Result<Sealed> {
    let nonce = random::<12>()?;
    let cipher = Aes256Gcm::new_from_slice(&**key).map_err(|_| "crypto")?;
    let ciphertext = cipher
        .encrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: plaintext,
                aad,
            },
        )
        .map_err(|_| "crypto")?;
    Ok(Sealed {
        nonce,
        ciphertext: BASE64.encode(ciphertext),
    })
}

fn open(key: &Key, sealed: &Sealed, aad: &[u8]) -> Result<Zeroizing<Vec<u8>>> {
    let cipher = Aes256Gcm::new_from_slice(&**key).map_err(|_| "crypto")?;
    let ciphertext = BASE64
        .decode(&sealed.ciphertext)
        .map_err(|_| "invalidData")?;
    cipher
        .decrypt(
            Nonce::from_slice(&sealed.nonce),
            Payload {
                msg: &ciphertext,
                aad,
            },
        )
        .map(Zeroizing::new)
        .map_err(|_| "authentication")
}

fn wrap(id: &str, purpose: &str, secret: &str, key: &Key) -> Result<Wrapper> {
    let salt = random::<16>()?;
    let derived = derive(secret, &salt)?;
    let aad = format!("ELAR-PASS/{VERSION}/{id}/{purpose}");
    Ok(Wrapper {
        salt,
        sealed: seal(&derived, &**key, aad.as_bytes())?,
    })
}

pub fn validate_password(password: &str) -> Result<()> {
    if password.chars().count() < 12 || password.len() > 1024 {
        return Err("passwordLength");
    }
    Ok(())
}

impl Envelope {
    pub fn create(password: &str, plaintext: &[u8]) -> Result<(Self, Key, Zeroizing<String>)> {
        Self::create_with_recovery(password, plaintext, recovery_key()?)
    }

    pub(super) fn create_with_recovery(
        password: &str,
        plaintext: &[u8],
        recovery: Zeroizing<String>,
    ) -> Result<(Self, Key, Zeroizing<String>)> {
        validate_password(password)?;
        let id = token()?;
        let key = Zeroizing::new(random::<32>()?);
        let mut envelope = Self {
            version: VERSION,
            password: wrap(&id, "password", password, &key)?,
            recovery: wrap(&id, "recovery", &recovery, &key)?,
            id,
            payload: Sealed {
                nonce: [0; 12],
                ciphertext: String::new(),
            },
        };
        envelope.replace_payload(&key, plaintext)?;
        Ok((envelope, key, recovery))
    }

    pub fn authenticate(&self, secret: &str, recovery: bool) -> Result<Key> {
        self.authenticate_and_normalize(secret, recovery)
            .map(|(key, _)| key)
    }

    fn authenticate_and_normalize(
        &self,
        secret: &str,
        recovery: bool,
    ) -> Result<(Key, Option<Zeroizing<String>>)> {
        if self.version != VERSION {
            return Err("version");
        }
        if secret.len() > 1024
            || self.id.len() != 32
            || !self
                .id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        {
            return Err("invalidData");
        }
        let (wrapper, role) = if recovery {
            (&self.recovery, "recovery")
        } else {
            (&self.password, "password")
        };
        let aad = format!("ELAR-PASS/{VERSION}/{}/{role}", self.id);
        let mut normalized = recovery.then(|| normalize_recovery(secret));
        let unwrap = |candidate| {
            open(
                &derive(candidate, &wrapper.salt)?,
                &wrapper.sealed,
                aad.as_bytes(),
            )
        };
        let candidate = normalized.as_deref().map_or(secret, String::as_str);
        let bytes = match unwrap(candidate) {
            Err("authentication")
                if recovery && secret.trim().len() == 43 && candidate != secret.trim() =>
            {
                let bytes = unwrap(secret.trim())?;
                normalized = Some(Zeroizing::new(secret.trim().to_owned()));
                bytes
            }
            result => result?,
        };
        let mut key = Zeroizing::new([0; 32]);
        if bytes.len() != key.len() {
            return Err("invalidData");
        }
        key.copy_from_slice(&bytes);
        self.plaintext(&key)?; // Authenticate the payload and both key wrappers before trusting it.
        Ok((key, normalized))
    }

    fn payload_aad(&self) -> Result<Vec<u8>> {
        serde_json::to_vec(&(
            "ELAR-PASS/data",
            self.version,
            &self.id,
            &self.password,
            &self.recovery,
        ))
        .map_err(|_| "invalidData")
    }

    pub fn plaintext(&self, key: &Key) -> Result<Zeroizing<Vec<u8>>> {
        open(key, &self.payload, &self.payload_aad()?)
    }

    pub fn replace_payload(&mut self, key: &Key, plaintext: &[u8]) -> Result<()> {
        self.payload = seal(key, plaintext, &self.payload_aad()?)?;
        Ok(())
    }

    pub fn change_password(
        &mut self,
        current: &str,
        password: &str,
        recovery: &str,
    ) -> Result<Key> {
        validate_password(password)?;
        let key = self.authenticate(current, false)?;
        let (_, verified_recovery) = self.authenticate_and_normalize(recovery, true)?;
        self.rekey(&key, password, &verified_recovery.ok_or("authentication")?)
    }

    pub fn rotate_recovery(
        &mut self,
        key: &Key,
        password: &str,
    ) -> Result<(Key, Zeroizing<String>)> {
        validate_password(password)?;
        let recovery = recovery_key()?;
        let next_key = self.rekey(key, password, &recovery)?;
        Ok((next_key, recovery))
    }

    fn rekey(&mut self, key: &Key, password: &str, recovery: &str) -> Result<Key> {
        let plaintext = self.plaintext(key)?;
        let next_key = Zeroizing::new(random::<32>()?);
        let mut next = Self {
            version: self.version,
            id: self.id.clone(),
            password: wrap(&self.id, "password", password, &next_key)?,
            recovery: wrap(&self.id, "recovery", recovery, &next_key)?,
            payload: Sealed {
                nonce: [0; 12],
                ciphertext: String::new(),
            },
        };
        next.replace_payload(&next_key, &plaintext)?;
        *self = next;
        Ok(next_key)
    }
}
