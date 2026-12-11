import 'package:flutter/material.dart';

class MonitoringSectionState {
  final String title;
  final String status;
  final String summaryText;

  const MonitoringSectionState({
    required this.title,
    required this.status,
    required this.summaryText,
  });
}

class ParentMonitoringDashboardScreen extends StatelessWidget {
  final String parentName;
  final List<String> childNames;
  final String selectedChildName;
  final ValueChanged<String> onSelectChild;
  final List<MonitoringSectionState> sections;

  const ParentMonitoringDashboardScreen({
    super.key,
    required this.parentName,
    required this.childNames,
    required this.selectedChildName,
    required this.onSelectChild,
    required this.sections,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Welcome, $parentName')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          DropdownButtonFormField<String>(
            value: selectedChildName,
            decoration: const InputDecoration(labelText: 'Selected Child'),
            items: childNames
                .map((name) => DropdownMenuItem(value: name, child: Text(name)))
                .toList(),
            onChanged: (v) {
              if (v != null) onSelectChild(v);
            },
          ),
          const SizedBox(height: 16),
          ...sections.map(
            (section) => Card(
              margin: const EdgeInsets.only(bottom: 12),
              child: ListTile(
                title: Text(section.title),
                subtitle: Text(section.summaryText),
                trailing: Chip(label: Text(section.status)),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
