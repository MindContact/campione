# Changelog

All notable changes to campione are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Device:** the sampler as a tracker device in Hexline's device interface
  (api 1), id `'sampler'`, with its factory presets; pure JavaScript that runs
  in an AudioWorklet and in Node.
- **Voices:** `Voices` plays the device with several voices outside a
  tracker: one voice per key, the oldest stolen when they run out, velocity,
  pitch bend.
- **Worklet:** the processor `'campione'` and `createCampioneNode(ctx)`, to
  play it from a page with messages on the node's port.
- **Editor:** the instrument editor for a host page, built with the control
  kit the host passes; with the device it makes the library a plugin for
  Hexline and for any host that speaks the same interface.
- **Demo:** a page that plays a phrase with each preset.
