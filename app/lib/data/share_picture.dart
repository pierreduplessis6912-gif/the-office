// Hands a picture and the words under it to the phone's own share screen, where the person picks the app and who it is for. Nothing is sent by The Office itself.
import 'dart:typed_data';

import 'package:share_plus/share_plus.dart';

/// Opens the share screen; false when this device has none.
typedef PictureSharer = Future<bool> Function(Uint8List picture, String words, String fileName);

Future<bool> sharePicture(Uint8List picture, String words, String fileName) async {
  try {
    await SharePlus.instance.share(ShareParams(files: <XFile>[XFile.fromData(picture, mimeType: fileName.endsWith('.png') ? 'image/png' : 'image/jpeg', name: fileName)], fileNameOverrides: <String>[fileName], text: words));
    return true;   // closing the share screen without choosing anybody is the person's own choice, not a fault
  } catch (_) {
    return false;
  }
}

/// What became of a post that was handed to the share screen: an app took it, the screen was closed, or there is none.
enum Shared { sent, closed, none }

typedef PostSharer = Future<Shared> Function(List<Uint8List> pictures, String words, String fileName);

Future<Shared> sharePost(List<Uint8List> pictures, String words, String fileName) async {
  try {
    final r = await SharePlus.instance.share(ShareParams(files: <XFile>[for (final p in pictures) XFile.fromData(p, mimeType: 'image/png', name: fileName)], fileNameOverrides: <String>[for (var i = 1; i <= pictures.length; i++) '$fileName-$i.png'], text: words));
    return r.status == ShareResultStatus.dismissed ? Shared.closed : Shared.sent;
  } catch (_) {
    return Shared.none;
  }
}
