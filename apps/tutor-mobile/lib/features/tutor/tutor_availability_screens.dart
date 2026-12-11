import 'package:flutter/material.dart';

class TutorAvailabilityDashboardScreen extends StatelessWidget {
  final List<String> upcomingWindows;
  final int pendingLeaveCount;
  final VoidCallback onEditSchedule;

  const TutorAvailabilityDashboardScreen({
    super.key,
    required this.upcomingWindows,
    required this.pendingLeaveCount,
    required this.onEditSchedule,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Availability Dashboard')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              title: const Text('Pending Leave Requests'),
              trailing: Chip(label: Text('$pendingLeaveCount')),
            ),
          ),
          ...upcomingWindows.map((w) => Card(child: ListTile(title: Text(w)))),
          const SizedBox(height: 16),
          FilledButton(onPressed: onEditSchedule, child: const Text('Edit Weekly Hours')),
        ],
      ),
    );
  }
}

class TutorLeaveManagementScreen extends StatelessWidget {
  final List<String> leaveSummaries;
  final VoidCallback onSubmitLeave;

  const TutorLeaveManagementScreen({
    super.key,
    required this.leaveSummaries,
    required this.onSubmitLeave,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Leave Management')),
      floatingActionButton: FloatingActionButton(
        onPressed: onSubmitLeave,
        child: const Icon(Icons.add),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: leaveSummaries.map((l) => Card(child: ListTile(title: Text(l)))).toList(),
      ),
    );
  }
}
