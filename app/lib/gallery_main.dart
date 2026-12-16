// Entry point of the component gallery (a build of its own, started by hand). Not connected to any business.
import 'package:flutter/material.dart';

import 'core/office_theme.dart';
import 'features/gallery/gallery_page.dart';

void main() => runApp(MaterialApp(title: 'Office gallery', debugShowCheckedModeBanner: false, theme: officeTheme(), home: const GalleryPage()));
