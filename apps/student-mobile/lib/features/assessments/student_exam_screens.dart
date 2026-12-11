import 'dart:async';
import 'package:flutter/material.dart';

class StudentExaminationRunnerScreen extends StatefulWidget {
  final String examTitle;
  final DateTime serverDeadlineAt;
  final List<Map<String, dynamic>> questions;
  final Future<void> Function(String questionId, Map<String, dynamic> answerData) onSaveAnswer;
  final Future<void> Function() onSubmitExam;

  const StudentExaminationRunnerScreen({
    super.key,
    required this.examTitle,
    required this.serverDeadlineAt,
    required this.questions,
    required this.onSaveAnswer,
    required this.onSubmitExam,
  });

  @override
  State<StudentExaminationRunnerScreen> createState() => _StudentExaminationRunnerScreenState();
}

class _StudentExaminationRunnerScreenState extends State<StudentExaminationRunnerScreen> {
  int _currentIndex = 0;
  late Duration _remaining;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _remaining = widget.serverDeadlineAt.difference(DateTime.now().toUtc());
    if (_remaining.isNegative) _remaining = Duration.zero;
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final diff = widget.serverDeadlineAt.difference(DateTime.now().toUtc());
      setState(() {
        _remaining = diff.isNegative ? Duration.zero : diff;
      });
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final current = widget.questions.isNotEmpty ? widget.questions[_currentIndex] : null;
    final snap = (current?['questionSnapshot'] as Map<String, dynamic>?) ?? {};
    final options = (snap['options'] as List<dynamic>?) ?? [];
    final mins = _remaining.inMinutes;
    final secs = _remaining.inSeconds % 60;

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.examTitle),
        actions: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
            child: Text(
              '${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
      body: current == null
          ? const Center(child: Text('No questions loaded.'))
          : Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Question ${_currentIndex + 1} of ${widget.questions.length}',
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    (snap['questionText'] ?? '') as String,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 16),
                  ...options.map((raw) {
                    final opt = raw as Map<String, dynamic>;
                    return Card(
                      child: ListTile(
                        title: Text((opt['optionText'] ?? '') as String),
                        onTap: () => widget.onSaveAnswer(
                          current['questionId'] as String,
                          {'selectedOptionSequence': opt['sequenceNumber']},
                        ),
                      ),
                    );
                  }),
                  const Spacer(),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      OutlinedButton(
                        onPressed:
                            _currentIndex > 0 ? () => setState(() => _currentIndex--) : null,
                        child: const Text('Previous'),
                      ),
                      if (_currentIndex < widget.questions.length - 1)
                        FilledButton(
                          onPressed: () => setState(() => _currentIndex++),
                          child: const Text('Next'),
                        )
                      else
                        FilledButton(
                          onPressed: widget.onSubmitExam,
                          child: const Text('Submit Exam'),
                        ),
                    ],
                  ),
                ],
              ),
            ),
    );
  }
}
