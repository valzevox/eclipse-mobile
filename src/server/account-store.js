'use strict';

// Several signed-in accounts of one service (SoundCloud, Spotify), kept in one encrypted file:
// { active: { '<profile>': '<id>' }, accounts: [{ id, me, profiles: ['<profile>'], ...session }] }.
// Every account belongs to the Eclipse profiles it was signed in from: the open profile (`profile`) sees and uses
// only its own accounts, each profile has its own active one. Signing in to another account adds it, never
// overwrites; removing it takes it off this profile only (the session is dropped once no profile has it).
// A file from before is moved in: one account (the session itself), or accounts without profiles, go to 'default'.
// File access and encryption are injected: opts = { read() -> string|null, write(string), remove(), encrypt(plain) -> obj,
// decrypt(obj) -> plain|null, outdated(obj) -> bool (optional), legacyRead() -> string|null, legacyRemove(), valid(account) -> bool }

const FIRST_PROFILE = 'default';

class AccountStore {
  constructor(opts) {
    this.opts = opts;
    this.data = { active: {}, accounts: [] };
    this.profile = FIRST_PROFILE;
    this.loaded = false;
  }

  _parse(raw) {
    if (!raw) return null;
    try {
      const plain = this.opts.decrypt(JSON.parse(raw));
      return plain ? JSON.parse(plain) : null;
    } catch (_) {
      return null;
    }
  }

  load() {
    if (this.loaded) return this;
    this.loaded = true;
    const raw = this.opts.read();
    const saved = this._parse(raw);
    if (saved && Array.isArray(saved.accounts)) {
      const accounts = saved.accounts.filter((a) => a && a.id && this.opts.valid(a))
        .map((a) => ({ ...a, profiles: Array.isArray(a.profiles) && a.profiles.length ? a.profiles.map(String) : [FIRST_PROFILE] }));
      const active = saved.active && typeof saved.active === 'object' ? { ...saved.active } : (saved.active ? { [FIRST_PROFILE]: String(saved.active) } : {});
      this.data = { active, accounts };
      // written before phones could encrypt: again, now encrypted (if that fails the old file stays)
      if (this.opts.outdated && this.opts.outdated(JSON.parse(raw))) this.save();
    } else if (this.opts.legacyRead) {
      const old = this._parse(this.opts.legacyRead());
      if (old && this.opts.valid(old)) {
        const id = accountId(old);
        if (id) {
          this.data = { active: { [FIRST_PROFILE]: id }, accounts: [{ ...old, id, profiles: [FIRST_PROFILE] }] };
          if (this.save() && this.opts.legacyRemove) this.opts.legacyRemove();
        }
      }
    }
    return this;
  }

  // which Eclipse profile is open; its accounts are the only ones seen from now on
  setProfile(profile) {
    const p = String(profile || FIRST_PROFILE).slice(0, 64);
    this.profile = /^[\w-]+$/.test(p) ? p : FIRST_PROFILE;
    return this.active();
  }

  save() {
    try {
      if (!this.data.accounts.length) { this.opts.remove(); return true; }
      this.opts.write(JSON.stringify(this.opts.encrypt(JSON.stringify(this.data))));
      return true;
    } catch (_) {
      return false;
    }
  }

  _mine() {
    return this.data.accounts.filter((a) => a.profiles.includes(this.profile));
  }

  list() {
    const act = this.active();
    return this._mine().map((a) => ({ id: a.id, name: (a.me && a.me.name) || a.id, avatar: (a.me && a.me.avatar) || '', active: !!act && a.id === act.id, expired: !!a.expired }));
  }

  // an account of the open profile only
  get(id) {
    return id ? this._mine().find((a) => a.id === String(id)) || null : null;
  }

  active() {
    const mine = this._mine();
    return mine.find((a) => a.id === this.data.active[this.profile]) || mine[0] || null;
  }

  // adds the account to the open profile, or refreshes the saved one with the same id, and makes it active there
  upsert(account) {
    const id = accountId(account);
    if (!id) return null;
    const i = this.data.accounts.findIndex((a) => a.id === id);
    const profiles = new Set(i >= 0 ? this.data.accounts[i].profiles : []);
    profiles.add(this.profile);
    const next = { ...account, id, profiles: [...profiles] };
    if (i >= 0) this.data.accounts[i] = next; else this.data.accounts.push(next);
    this.data.active[this.profile] = id;
    return next;
  }

  // changes a saved account in place, whichever profile is open; which one is active stays as it is
  update(id, patch) {
    const acc = this.data.accounts.find((a) => a.id === String(id));
    if (!acc) return null;
    Object.assign(acc, patch);
    for (const k of Object.keys(patch)) if (patch[k] === undefined) delete acc[k];
    return acc;
  }

  switchTo(id) {
    if (!this.get(id)) return null;
    this.data.active[this.profile] = String(id);
    return this.active();
  }

  // off the open profile; the session itself goes once no profile keeps it
  remove(id) {
    const acc = this.get(id);
    if (!acc) return false;
    acc.profiles = acc.profiles.filter((p) => p !== this.profile);
    if (!acc.profiles.length) this.data.accounts = this.data.accounts.filter((a) => a !== acc);
    if (this.data.active[this.profile] === acc.id) delete this.data.active[this.profile];
    return true;
  }
}

function accountId(a) {
  if (!a) return '';
  if (a.id) return String(a.id);
  if (a.me && a.me.id) return String(a.me.id);
  return a.clientId ? `client:${a.clientId}` : '';
}

module.exports = { AccountStore, accountId };
