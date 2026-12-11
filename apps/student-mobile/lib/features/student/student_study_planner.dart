import 'package:flutter/material.dart';

class StudyActivityItem {
  final String id;
  final String title;
  final String activityType;
  final String status;

  const StudyActivityItem({
    required this.id,
    required this.title,
    required this.activityType,
    required this.status,
  });
}

/// Screen 1 — Study Dashboard
class StudyDashboardScreen extends StatelessWidget {
  final int todayPlannedCount;
  final int completedCount;
  final int studyMinutesToday;
  final VoidCallback onOpenPlanner;
  final VoidCallback onOpenTimer;

  const StudyDashboardScreen({
    super.key,
    required this.todayPlannedCount,
    required this.completedCount,
    required this.studyMinutesToday,
    required this.onOpenPlanner,
    required this.onOpenTimer,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Study Dashboard')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              title: const Text('Today’s Progress'),
              subtitle: Text('$completedCount of $todayPlannedCount planned activities completed'),
            ),
          ),
          Card(
            child: ListTile(
              title: const Text('Study Time Today'),
              subtitle: Text('$studyMinutesToday minutes recorded'),
              trailing: FilledButton(onPressed: onOpenTimer, child: const Text('Timer')),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton(onPressed: onOpenPlanner, child: const Text('Open Study Planner')),
        ],
      ),
    );
  }
}

/// Screen 2 — Study Planner
class StudyPlannerScreen extends StatelessWidget {
  final List<StudyActivityItem> activities;
  final ValueChanged<String> onComplete;

  const StudyPlannerScreen({
    super.key,
    required this.activities,
    required this.onComplete,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Study Planner')),
      body: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: activities.length,
        itemBuilder: (context, index) {
          final item = activities[index];
          return Card(
            child: ListTile(
              title: Text(item.title),
              subtitle: Text('${item.activityType} · ${item.status}'),
              trailing: item.status == 'PLANNED'
                  ? TextButton(
                      onPressed: () => onComplete(item.id),
                      child: const Text('Complete'),
                    )
                  : null,
            ),
          );
        },
      ),
    );
  }
}

/// Screen 3 — Create Study Activity
class CreateStudyActivityScreen extends StatefulWidget {
  final Future<void> Function(String title, String activityType, String priority) onCreate;

  const CreateStudyActivityScreen({super.key, required this.onCreate});

  @override
  State<CreateStudyActivityScreen> createState() => _CreateStudyActivityScreenState();
}

class _CreateStudyActivityScreenState extends State<CreateStudyActivityScreen> {
  final _titleController = TextEditingController();
  String _activityType = 'SELF_STUDY';
  String _priority = 'MEDIUM';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Create Study Activity')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(
            controller: _titleController,
            decoration: const InputDecoration(labelText: 'Activity Title'),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _activityType,
            decoration: const InputDecoration(labelText: 'Activity Type'),
            items: const [
              DropdownMenuItem(value: 'SELF_STUDY', child: Text('Self Study')),
              DropdownMenuItem(value: 'REVISION', child: Text('Revision')),
              DropdownMenuItem(value: 'PRACTICE', child: Text('Practice')),
            ],
            onChanged: (v) => setState(() => _activityType = v ?? 'SELF_STUDY'),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _priority,
            decoration: const InputDecoration(labelText: 'Priority'),
            items: const [
              DropdownMenuItem(value: 'LOW', child: Text('Low')),
              DropdownMenuItem(value: 'MEDIUM', child: Text('Medium')),
              DropdownMenuItem(value: 'HIGH', child: Text('High')),
            ],
            onChanged: (v) => setState(() => _priority = v ?? 'MEDIUM'),
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: () => widget.onCreate(_titleController.text, _activityType, _priority),
            child: const Text('Save Activity'),
          ),
        ],
      ),
    );
  }
}

/// Screen 4 — Learning Goals
class LearningGoalsScreen extends StatelessWidget {
  final List<String> goalSummaries;

  const LearningGoalsScreen({super.key, required this.goalSummaries});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Learning Goals')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: goalSummaries.map((g) => Card(child: ListTile(title: Text(g)))).toList(),
      ),
    );
  }
}

/// Screen 5 — Study Timer
class StudyTimerScreen extends StatelessWidget {
  final int elapsedSeconds;
  final bool isPaused;
  final VoidCallback onTogglePause;
  final VoidCallback onStop;

  const StudyTimerScreen({
    super.key,
    required this.elapsedSeconds,
    required this.isPaused,
    required this.onTogglePause,
    required this.onStop,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Study Timer')),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text('${elapsedSeconds ~/ 60}m ${elapsedSeconds % 60}s',
                style: Theme.of(context).textTheme.displayMedium),
            const SizedBox(height: 24),
            Wrap(
              spacing: 12,
              children: [
                OutlinedButton(
                  onPressed: onTogglePause,
                  child: Text(isPaused ? 'Resume' : 'Pause'),
                ),
                FilledButton(onPressed: onStop, child: const Text('Stop & Save')),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Screen 6 — Learning Activity History
class LearningActivityHistoryScreen extends StatelessWidget {
  final List<String> timelineItems;

  const LearningActivityHistoryScreen({super.key, required this.timelineItems});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Learning Activity History')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: timelineItems.map((e) => Card(child: ListTile(title: Text(e)))).toList(),
      ),
    );
  }
}

/// Screen 7 — Study Preferences
class StudyPreferencesScreen extends StatelessWidget {
  final String timezone;
  final VoidCallback onSave;

  const StudyPreferencesScreen({super.key, required this.timezone, required this.onSave});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Study Preferences')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ListTile(title: const Text('Timezone'), subtitle: Text(timezone)),
            const SizedBox(height: 16),
            FilledButton(onPressed: onSave, child: const Text('Save Reminder Preferences')),
          ],
        ),
      ),
    );
  }
}
