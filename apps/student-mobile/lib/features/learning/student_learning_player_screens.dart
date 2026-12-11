import 'dart:collection';
import 'package:flutter/material.dart';

class OfflineProgressEvent {
  final String eventId;
  final String lessonId;
  final String eventType;
  final DateTime occurredAt;
  final int? videoPositionSeconds;
  final int? deltaWatchedSeconds;
  final int? documentPage;
  final bool? confirmedCompletion;

  OfflineProgressEvent({
    required this.eventId,
    required this.lessonId,
    required this.eventType,
    required this.occurredAt,
    this.videoPositionSeconds,
    this.deltaWatchedSeconds,
    this.documentPage,
    this.confirmedCompletion,
  });

  Map<String, dynamic> toJson() => {
        'eventId': eventId,
        'lessonId': lessonId,
        'eventType': eventType,
        'occurredAt': occurredAt.toUtc().toIso8601String(),
        if (videoPositionSeconds != null) 'videoPositionSeconds': videoPositionSeconds,
        if (deltaWatchedSeconds != null) 'deltaWatchedSeconds': deltaWatchedSeconds,
        if (documentPage != null) 'documentPage': documentPage,
        if (confirmedCompletion != null) 'confirmedCompletion': confirmedCompletion,
      };
}

class OfflineProgressQueue {
  final Queue<OfflineProgressEvent> _queue = Queue<OfflineProgressEvent>();

  int get pendingCount => _queue.length;

  void enqueue(OfflineProgressEvent event) {
    final exists = _queue.any((e) => e.eventId == event.eventId);
    if (!exists) {
      _queue.addLast(event);
    }
  }

  Future<void> flush(
    Future<void> Function(List<Map<String, dynamic>> batch) syncBatchFn,
  ) async {
    if (_queue.isEmpty) return;
    final batch = _queue.map((e) => e.toJson()).toList();
    await syncBatchFn(batch);
    _queue.clear();
  }

  void clearOnLogout() {
    _queue.clear();
  }
}

class StudentLearningDashboardScreen extends StatelessWidget {
  final List<Map<String, dynamic>> enrolledCourses;
  final void Function(String courseId, String courseName) onOpenCourse;

  const StudentLearningDashboardScreen({
    super.key,
    required this.enrolledCourses,
    required this.onOpenCourse,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Learning')),
      body: ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: enrolledCourses.length,
        itemBuilder: (context, index) {
          final course = enrolledCourses[index];
          final progress = ((course['progressPercentage'] ?? 0) as num).toDouble();
          return Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    (course['courseName'] ?? '') as String,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 6),
                  LinearProgressIndicator(value: (progress / 100).clamp(0.0, 1.0)),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('${progress.toStringAsFixed(0)}% complete'),
                      FilledButton(
                        onPressed: () => onOpenCourse(
                          course['courseId'] as String,
                          (course['courseName'] ?? '') as String,
                        ),
                        child: const Text('Continue'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class MobileLessonPlayerScreen extends StatelessWidget {
  final String courseTitle;
  final String lessonTitle;
  final String lessonType;
  final List<Map<String, dynamic>> modules;
  final VoidCallback onCompleteLesson;

  const MobileLessonPlayerScreen({
    super.key,
    required this.courseTitle,
    required this.lessonTitle,
    required this.lessonType,
    required this.modules,
    required this.onCompleteLesson,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(courseTitle)),
      drawer: Drawer(
        child: ListView(
          children: [
            DrawerHeader(child: Text(courseTitle)),
            ...modules.map((mod) {
              final lessons = (mod['lessons'] as List<dynamic>?) ?? [];
              return ExpansionTile(
                title: Text((mod['title'] ?? '') as String),
                children: lessons
                    .map((l) => ListTile(
                          title: Text((l['title'] ?? '') as String),
                          subtitle: Text((l['lessonType'] ?? '') as String),
                        ))
                    .toList(),
              );
            }),
          ],
        ),
      ),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Chip(label: Text(lessonType)),
            const SizedBox(height: 8),
            Text(lessonTitle, style: Theme.of(context).textTheme.headlineSmall),
            const Spacer(),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: onCompleteLesson,
                icon: const Icon(Icons.check_circle_outline),
                label: const Text('Complete Lesson'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
