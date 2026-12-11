import 'package:flutter/material.dart';

class StudentOnboardingWizardScreen extends StatefulWidget {
  final int initialStep;
  final List<String> pathwayNames;
  final Future<void> Function(String stepCode, Map<String, dynamic> payload, bool complete)
      onSaveStep;

  const StudentOnboardingWizardScreen({
    super.key,
    this.initialStep = 0,
    required this.pathwayNames,
    required this.onSaveStep,
  });

  @override
  State<StudentOnboardingWizardScreen> createState() =>
      _StudentOnboardingWizardScreenState();
}

class _StudentOnboardingWizardScreenState extends State<StudentOnboardingWizardScreen> {
  static const _stepCodes = [
    'BASIC_PROFILE',
    'EDUCATION_PATHWAY',
    'ACADEMIC_CONTEXT',
    'ENROLMENT',
    'LEARNING_PREFERENCES',
    'REVIEW_COMPLETE',
  ];

  late int _stepIndex;
  final _firstNameController = TextEditingController();
  final _lastNameController = TextEditingController();
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _stepIndex = widget.initialStep;
  }

  @override
  void dispose() {
    _firstNameController.dispose();
    _lastNameController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final progress = (_stepIndex + 1) / _stepCodes.length;
    return Scaffold(
      appBar: AppBar(title: const Text('Student Onboarding')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            LinearProgressIndicator(value: progress),
            const SizedBox(height: 12),
            Text(
              'Step ${_stepIndex + 1} of ${_stepCodes.length}',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 16),
            if (_stepIndex == 0) ...[
              TextField(
                controller: _firstNameController,
                decoration: const InputDecoration(
                  labelText: 'First Name',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _lastNameController,
                decoration: const InputDecoration(
                  labelText: 'Last Name',
                  border: OutlineInputBorder(),
                ),
              ),
            ] else
              Text('Configure ${_stepCodes[_stepIndex]}'),
            const Spacer(),
            FilledButton(
              onPressed: _saving
                  ? null
                  : () async {
                      setState(() => _saving = true);
                      final isLast = _stepIndex == _stepCodes.length - 1;
                      await widget.onSaveStep(
                        _stepCodes[_stepIndex],
                        {
                          'firstName': _firstNameController.text.trim(),
                          'lastName': _lastNameController.text.trim(),
                        },
                        isLast,
                      );
                      if (!isLast && mounted) {
                        setState(() {
                          _stepIndex += 1;
                          _saving = false;
                        });
                      }
                    },
              child: Text(
                _stepIndex == _stepCodes.length - 1
                    ? 'Complete Onboarding'
                    : 'Save & Continue',
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class StudentHomeDashboardScreen extends StatelessWidget {
  final String studentName;
  final int completionPct;
  final List<Map<String, String>> contexts;
  final String? activeEnrolmentId;
  final ValueChanged<String> onSwitchContext;
  final List<String> activeCourses;

  const StudentHomeDashboardScreen({
    super.key,
    required this.studentName,
    required this.completionPct,
    required this.contexts,
    required this.activeEnrolmentId,
    required this.onSwitchContext,
    required this.activeCourses,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Welcome, $studentName')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              title: Text('Profile Completion: $completionPct%'),
              subtitle: LinearProgressIndicator(value: completionPct / 100),
            ),
          ),
          if (contexts.isNotEmpty) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: activeEnrolmentId ?? contexts.first['id'],
              decoration: const InputDecoration(
                labelText: 'Academic Context',
                border: OutlineInputBorder(),
              ),
              items: contexts
                  .map((c) => DropdownMenuItem(
                        value: c['id'],
                        child: Text(c['label'] ?? 'Context'),
                      ))
                  .toList(),
              onChanged: (v) {
                if (v != null) onSwitchContext(v);
              },
            ),
          ],
          const SizedBox(height: 16),
          Text('Active Courses', style: Theme.of(context).textTheme.titleMedium),
          if (activeCourses.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('No active courses yet.'),
              ),
            )
          else
            ...activeCourses.map((c) => Card(child: ListTile(title: Text(c)))),
        ],
      ),
    );
  }
}
