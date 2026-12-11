import 'package:flutter/material.dart';

class StudentAssignmentsScreen extends StatelessWidget {
  final List<Map<String, dynamic>> assignments;
  final void Function(Map<String, dynamic> assignment) onOpenAssignment;

  const StudentAssignmentsScreen({
    super.key,
    required this.assignments,
    required this.onOpenAssignment,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Assignments')),
      body: ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: assignments.length,
        itemBuilder: (context, idx) {
          final item = assignments[idx];
          final latest = item['latestSubmission'] as Map<String, dynamic>?;
          final status = (latest?['submissionStatus'] ?? 'NOT_STARTED') as String;
          return Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: ListTile(
              title: Text((item['title'] ?? '') as String),
              subtitle: Text('Due: ${item['dueAt']} • Max: ${item['maximumMarks']}'),
              trailing: Chip(label: Text(status)),
              onTap: () => onOpenAssignment(item),
            ),
          );
        },
      ),
    );
  }
}

class StudentAssignmentSubmissionScreen extends StatefulWidget {
  final String assignmentTitle;
  final Future<void> Function(String writtenAnswer, List<String> attachmentCategories) onSubmit;

  const StudentAssignmentSubmissionScreen({
    super.key,
    required this.assignmentTitle,
    required this.onSubmit,
  });

  @override
  State<StudentAssignmentSubmissionScreen> createState() =>
      _StudentAssignmentSubmissionScreenState();
}

class _StudentAssignmentSubmissionScreenState extends State<StudentAssignmentSubmissionScreen> {
  final TextEditingController _answerController = TextEditingController();
  final List<String> _attachments = [];
  bool _submitting = false;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.assignmentTitle)),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _answerController,
              maxLines: 6,
              decoration: const InputDecoration(
                labelText: 'Written Answer',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              children: [
                OutlinedButton.icon(
                  onPressed: () => setState(() => _attachments.add('HANDWRITTEN_PAGE')),
                  icon: const Icon(Icons.camera_alt_outlined),
                  label: const Text('Add Handwritten Photo'),
                ),
                OutlinedButton.icon(
                  onPressed: () => setState(() => _attachments.add('AUDIO')),
                  icon: const Icon(Icons.mic_none),
                  label: const Text('Record Audio'),
                ),
                OutlinedButton.icon(
                  onPressed: () => setState(() => _attachments.add('DOCUMENT')),
                  icon: const Icon(Icons.attach_file),
                  label: const Text('Attach PDF/Doc'),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text('Attached items: ${_attachments.length}'),
            const Spacer(),
            FilledButton(
              onPressed: _submitting
                  ? null
                  : () async {
                      setState(() => _submitting = true);
                      try {
                        await widget.onSubmit(_answerController.text, _attachments);
                      } finally {
                        if (mounted) setState(() => _submitting = false);
                      }
                    },
              child: Text(_submitting ? 'Submitting...' : 'Submit Assignment'),
            ),
          ],
        ),
      ),
    );
  }
}
