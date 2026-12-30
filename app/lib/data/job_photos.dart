// The photos of a job, before, during and after the work (docs/decisions/job-photos.md), as the engine sent them. No widgets.
import '../engine/engine_api.dart';

abstract class JobPhotoApi {
  /// POST /engine/jobs/photo {jobId, photoId, of} keeps one with the job; {jobId, photoId, remove: true} takes it off.
  Future<EngineResponse> jobPhoto(Map<String, Object?> body);
}

enum JobPhase { before, during, after }

const Map<JobPhase, String> phaseWords = <JobPhase, String>{JobPhase.before: 'Before', JobPhase.during: 'During', JobPhase.after: 'After'};

class JobPhoto {
  const JobPhoto({required this.photoId, required this.of, this.on = ''});
  final int photoId;
  final JobPhase of;
  final String on;

  static List<JobPhoto> read(Object? v) => <JobPhoto>[
        if (v is List)
          for (final p in v)
            if (p is Map && p['photoId'] is int)
              for (final w in JobPhase.values)
                if (w.name == p['of']) JobPhoto(photoId: p['photoId'] as int, of: w, on: p['on'] is String ? p['on'] as String : ''),
      ];
}
