# VoiceDeck Privacy Policy

Last updated: 2026-12-10

VoiceDeck (the Even G2 plugin and its PC companion program) is built so that your data stays between your own devices. The developer runs no server and receives no data from you.

## What data is handled, and where

| Data | Where it goes |
|---|---|
| Claude Code session info: prompt excerpts, Claude's replies, commands run, file paths | Your PC → **your own** Cloudflare Worker → your phone and glasses |
| Voice recordings (phone or glasses microphone) | Your phone → your own Cloudflare Worker → **your PC**, where it is turned into text and then discarded. Recordings are not stored. |
| Camera image when scanning the pairing QR | Processed on the phone only, never sent or stored |
| Pairing keys and settings | Stored on your phone (app local storage) and your PC |

- The relay runs in **your** Cloudflare account. Cloudflare's own privacy policy applies to that service.
- Instructions you send go to Claude Code on your PC, which sends them to Anthropic under Anthropic's terms and privacy policy.
- No analytics, advertising, or tracking. No data is sold or shared with third parties by the developer.

## Permissions

- **Camera**: scan the pairing QR code.
- **Phone / glasses microphone**: record voice instructions, only while you are recording.

## Deleting your data

- Remove a device: VoiceDeck dashboard → Registered devices → Delete.
- Remove everything: uninstall the plugin and the PC program, and delete the `voicedeck` Worker in your Cloudflare dashboard.

## Contact

Questions: open an issue at https://github.com/HongIsaac01/Project_EvenG2/issues
