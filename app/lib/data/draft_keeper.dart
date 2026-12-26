// Keeps the one quote that is being made, so a phone call, a dead battery or a wrong tap does not lose it. On this phone only, encrypted, and forgotten when the person signs out or the quote is made.
import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'quote_draft.dart';

abstract class DraftKeeper {
  Future<DraftQuote?> read();
  Future<void> keep(DraftQuote quote);
  Future<void> forget();
}

/// Where the phone cannot keep things the quote is simply not kept: making it goes on.
class PhoneDraftKeeper implements DraftKeeper {
  const PhoneDraftKeeper([this._storage = const FlutterSecureStorage()]);
  static const String storageKey = 'quote_being_made';
  final FlutterSecureStorage _storage;

  @override
  Future<DraftQuote?> read() async {
    try {
      final kept = await _storage.read(key: storageKey);
      return kept == null ? null : DraftQuote.read(jsonDecode(kept));
    } on Object {
      return null;
    }
  }

  @override
  Future<void> keep(DraftQuote quote) async {
    try {
      quote.isEmpty ? await _storage.delete(key: storageKey) : await _storage.write(key: storageKey, value: jsonEncode(quote.toJson()));
    } on Object {
      return;
    }
  }

  @override
  Future<void> forget() async {
    try {
      await _storage.delete(key: storageKey);
    } on Object {
      return;
    }
  }
}
