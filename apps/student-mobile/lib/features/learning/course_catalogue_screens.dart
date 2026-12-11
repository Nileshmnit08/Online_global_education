import 'dart:convert';
import 'package:flutter/material.dart';

class CatalogueCourseItem {
  final String id;
  final String courseCode;
  final String courseName;
  final String? shortDescription;
  final String difficultyLevel;
  final String languageCode;
  final String? subjectName;
  final String? pathwayName;
  final int moduleCount;
  final int lessonCount;
  final int previewLessonCount;

  CatalogueCourseItem({
    required this.id,
    required this.courseCode,
    required this.courseName,
    this.shortDescription,
    required this.difficultyLevel,
    required this.languageCode,
    this.subjectName,
    this.pathwayName,
    required this.moduleCount,
    required this.lessonCount,
    required this.previewLessonCount,
  });

  factory CatalogueCourseItem.fromJson(Map<String, dynamic> json) {
    return CatalogueCourseItem(
      id: json['id'] as String,
      courseCode: (json['courseCode'] ?? '') as String,
      courseName: (json['courseName'] ?? '') as String,
      shortDescription: json['shortDescription'] as String?,
      difficultyLevel: (json['difficultyLevel'] ?? 'BEGINNER') as String,
      languageCode: (json['languageCode'] ?? 'en') as String,
      subjectName: json['subjectName'] as String?,
      pathwayName: json['pathwayName'] as String?,
      moduleCount: (json['moduleCount'] ?? 0) as int,
      lessonCount: (json['lessonCount'] ?? 0) as int,
      previewLessonCount: (json['previewLessonCount'] ?? 0) as int,
    );
  }
}

class CourseCatalogueScreen extends StatefulWidget {
  final Future<List<CatalogueCourseItem>> Function(String? search) fetchCourses;
  final Future<Map<String, dynamic>> Function(String courseId) fetchCourseContent;

  const CourseCatalogueScreen({
    super.key,
    required this.fetchCourses,
    required this.fetchCourseContent,
  });

  @override
  State<CourseCatalogueScreen> createState() => _CourseCatalogueScreenState();
}

class _CourseCatalogueScreenState extends State<CourseCatalogueScreen> {
  final TextEditingController _searchController = TextEditingController();
  List<CatalogueCourseItem> _courses = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load([String? search]) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final items = await widget.fetchCourses(search);
      if (!mounted) return;
      setState(() => _courses = items);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Course Catalogue')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: TextField(
              controller: _searchController,
              decoration: InputDecoration(
                hintText: 'Search school, veterinary, or dairy courses...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.arrow_forward),
                  onPressed: () => _load(_searchController.text.trim()),
                ),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onSubmitted: (val) => _load(val.trim()),
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Text(_error!, style: const TextStyle(color: Colors.red)),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : ListView.builder(
                    itemCount: _courses.length,
                    itemBuilder: (context, index) {
                      final course = _courses[index];
                      return Card(
                        margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        child: ListTile(
                          title: Text(course.courseName),
                          subtitle: Text(
                            '${course.pathwayName ?? "General"} • ${course.moduleCount} modules • ${course.lessonCount} lessons',
                          ),
                          trailing: Chip(label: Text(course.difficultyLevel)),
                          onTap: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => CourseOutlineScreen(
                                  courseTitle: course.courseName,
                                  courseId: course.id,
                                  fetchCourseContent: widget.fetchCourseContent,
                                ),
                              ),
                            );
                          },
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

class CourseOutlineScreen extends StatelessWidget {
  final String courseTitle;
  final String courseId;
  final Future<Map<String, dynamic>> Function(String courseId) fetchCourseContent;

  const CourseOutlineScreen({
    super.key,
    required this.courseTitle,
    required this.courseId,
    required this.fetchCourseContent,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(courseTitle)),
      body: FutureBuilder<Map<String, dynamic>>(
        future: fetchCourseContent(courseId),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return Center(child: Text('Error: ${snapshot.error}'));
          }
          final modules = (snapshot.data?['modules'] as List<dynamic>?) ?? [];
          if (modules.isEmpty) {
            return const Center(child: Text('No published modules available yet.'));
          }
          return ListView.builder(
            padding: const EdgeInsets.all(12),
            itemCount: modules.length,
            itemBuilder: (context, idx) {
              final mod = modules[idx] as Map<String, dynamic>;
              final lessons = (mod['lessons'] as List<dynamic>?) ?? [];
              return Card(
                child: ExpansionTile(
                  title: Text('Module ${idx + 1}: ${mod['title']}'),
                  subtitle: Text('${lessons.length} lessons'),
                  children: lessons.map((raw) {
                    final lesson = raw as Map<String, dynamic>;
                    final isPreview = lesson['isPreview'] == true;
                    return ListTile(
                      leading: Icon(
                        isPreview ? Icons.play_circle_outline : Icons.lock_outline,
                      ),
                      title: Text((lesson['title'] ?? '') as String),
                      subtitle: Text('${lesson['lessonType']} • ${lesson['durationMinutes']} min'),
                      trailing: Text(isPreview ? 'Preview' : 'Enrolled'),
                      onTap: isPreview
                          ? () {
                              showDialog<void>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text((lesson['title'] ?? '') as String),
                                  content: SingleChildScrollView(
                                    child: Text(jsonEncode(lesson['contentBlocks'] ?? [])),
                                  ),
                                  actions: [
                                    TextButton(
                                      onPressed: () => Navigator.pop(context),
                                      child: const Text('Close'),
                                    ),
                                  ],
                                ),
                              );
                            }
                          : null,
                    );
                  }).toList(),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
