#!/usr/bin/env node
// Prints an APP_PASSWORD_HASH line for apps/api/.env. The password is read
// from the terminal with echo off, so it never lands in shell history.
//
//   node tools/make-password-hash.mjs
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: true,
});
rl.stdoutMuted = true;
rl._writeToOutput = (s) => {
  if (!rl.stdoutMuted) rl.output.write(s);
};

rl.question("Password baru: ", (password) => {
  rl.stdoutMuted = false;
  rl.output.write("\n");
  rl.close();
  if (password.length < 8) {
    console.error("Minimal 8 karakter.");
    process.exit(1);
  }
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64);
  console.log(
    `APP_PASSWORD_HASH=scrypt$${salt.toString("hex")}$${key.toString("hex")}`,
  );
});
