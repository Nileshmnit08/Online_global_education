import 'package:flutter/material.dart';

class PublicTutorCardModel {
  final String tutorId;
  final String seoSlug;
  final String displayName;
  final String headline;
  final int experienceYears;
  final String? startingPriceLabel;

  const PublicTutorCardModel({
    required this.tutorId,
    required this.seoSlug,
    required this.displayName,
    required this.headline,
    required this.experienceYears,
    this.startingPriceLabel,
  });
}

class FindTutorScreen extends StatelessWidget {
  final List<PublicTutorCardModel> tutors;
  final ValueChanged<String> onSearch;
  final ValueChanged<PublicTutorCardModel> onOpenProfile;

  const FindTutorScreen({
    super.key,
    required this.tutors,
    required this.onSearch,
    required this.onOpenProfile,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Find a Tutor')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search by tutor, subject, or pathway',
              ),
              onSubmitted: onSearch,
            ),
          ),
          Expanded(
            child: tutors.isEmpty
                ? const Center(child: Text('No published tutors found'))
                : ListView.builder(
                    itemCount: tutors.length,
                    itemBuilder: (context, index) {
                      final t = tutors[index];
                      return Card(
                        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                        child: ListTile(
                          title: Text(t.displayName),
                          subtitle: Text('${t.headline} · ${t.experienceYears} yrs'),
                          trailing: Text(t.startingPriceLabel ?? ''),
                          onTap: () => onOpenProfile(t),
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
